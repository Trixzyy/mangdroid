import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, actorOf, guildOf, readerOf } from "@api/context";
import { ApiProblem, badRequest, notFound } from "@api/errors";
import { requireGuild } from "@api/middleware/session";
import { pictureResponse } from "@api/routes/apply";
import { parseBody, parseParams } from "@api/validate";
import {
	countImages,
	countTemplates,
	createTemplate,
	deleteImage,
	deleteTemplate,
	findImage,
	findTemplate,
	listTemplates,
	saveImage,
} from "@database/repositories/applicationRepository";
import {
	applyApplicationSettings,
	asBuffer,
	checkImage,
	publishApplicationPanel,
	questionsOf,
	readApplicationConfig,
	readApplicationSettings,
	saveApplicationQuestions,
} from "@lib/applications";
import {
	APPLICATION_LIMITS,
	type ApplicationTemplate,
	applicationSettingsPatch,
	imageIdParams,
	questionsBody,
	templateBody,
	templateIdParams,
} from "@testify/shared";

/** A server's applications as its managers set them up; reviewing them is `/api/applications`, which asks staff levels. */
export const guildApplications = new Hono<ApiBindings>();

guildApplications.use("*", requireGuild);

guildApplications.get("/", async (context) =>
	context.json(await readApplicationSettings(context.get("client"), guildOf(context))),
);

guildApplications.patch("/", async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, applicationSettingsPatch);
	const settings = await applyApplicationSettings(
		context.get("client"),
		guild,
		patch,
		readerOf(context),
		context.get("session")?.userId ?? null,
	);
	await auditChange(context, {
		action: "applications.update",
		summary:
			patch.enabled === undefined
				? "Changed the moderator applications"
				: `Turned moderator applications ${patch.enabled ? "on" : "off"}`,
	});
	return context.json(settings);
});

guildApplications.put("/questions", async (context) => {
	const guild = guildOf(context);
	const { questions, version } = await parseBody(context, questionsBody);
	const saved = await saveApplicationQuestions(guild, questions, version, actorOf(context).id);
	if (saved === null) {
		throw new ApiProblem(
			409,
			"questions_changed",
			"Somebody else saved the questions meanwhile. Reload to see theirs.",
		);
	}
	await auditChange(context, {
		action: "applications.questions",
		summary: `Saved ${String(questions.length)} application question${questions.length === 1 ? "" : "s"}`,
	});
	return context.json({ version: saved });
});

guildApplications.post("/panel", async (context) => {
	const url = await publishApplicationPanel(context.get("client"), guildOf(context));
	await auditChange(context, { action: "applications.panel", summary: "Posted the moderator applications panel" });
	return context.json({ url });
});

guildApplications.get("/templates", async (context) => {
	const templates = await listTemplates(guildOf(context).id);
	const body: ApplicationTemplate[] = templates.map((template) => ({
		id: template.id,
		name: template.name,
		questions: questionsOf(template.questions).length,
		createdAt: template.createdAt.toISOString(),
	}));
	return context.json(body);
});

guildApplications.post("/templates", async (context) => {
	const guild = guildOf(context);
	const { name, questions } = await parseBody(context, templateBody);
	if ((await countTemplates(guild.id)) >= APPLICATION_LIMITS.templatesPerServer) {
		throw badRequest(
			`A server keeps at most ${String(APPLICATION_LIMITS.templatesPerServer)} templates. Delete one first.`,
		);
	}
	await createTemplate(guild.id, name, questions, actorOf(context).id);
	await auditChange(context, {
		action: "applications.template.save",
		summary: `Saved the application template ${name}`,
	});
	return context.body(null, 204);
});

guildApplications.get("/templates/:templateId", async (context) => {
	const { templateId } = parseParams(context, templateIdParams);
	const template = await findTemplate(guildOf(context).id, templateId);
	if (template === null) throw notFound("template_not_found", "There is no such template.");
	return context.json({ id: template.id, name: template.name, questions: questionsOf(template.questions) });
});

guildApplications.delete("/templates/:templateId", async (context) => {
	const { templateId } = parseParams(context, templateIdParams);
	if (!(await deleteTemplate(guildOf(context).id, templateId))) {
		throw notFound("template_not_found", "There is no such template.");
	}
	await auditChange(context, { action: "applications.template.delete", summary: "Deleted an application template" });
	return context.body(null, 204);
});

const REFUSALS = {
	type: "Only PNG, JPEG, WebP and GIF pictures can be uploaded.",
	size: `A picture can be at most ${String(APPLICATION_LIMITS.imageMaxBytes / 1024 / 1024)} MB.`,
	content: "That file is not the picture it says it is.",
	dimensions: "That picture is too large. Keep it under 4,096 pixels a side.",
} as const;

/** The body is the picture itself, never JSON, and is checked and drawn again before anything keeps it. */
guildApplications.post("/images", async (context) => {
	const guild = guildOf(context);
	const declared = context.req.header("content-type") ?? "";
	const body = new Uint8Array(await context.req.arrayBuffer());
	const checked = await checkImage(declared, body);
	if (typeof checked === "string") throw new ApiProblem(400, `image_${checked}`, REFUSALS[checked]);
	if ((await countImages(guild.id)) >= APPLICATION_LIMITS.imagesPerServer) {
		throw new ApiProblem(400, "image_quota", "This server has as many pictures as it can keep. Delete one first.");
	}

	const saved = await saveImage({ guildId: guild.id, ...checked, uploadedBy: actorOf(context).id });
	await auditChange(context, { action: "applications.image.upload", summary: "Uploaded an application picture" });
	return context.json(saved, 201);
});

guildApplications.get("/images/:imageId", async (context) => {
	const { imageId } = parseParams(context, imageIdParams);
	const image = await findImage(guildOf(context).id, imageId);
	if (image === null) throw notFound("image_not_found", "There is no such picture.");
	return pictureResponse(image.contentType, asBuffer(image.data));
});

guildApplications.delete("/images/:imageId", async (context) => {
	const { imageId } = parseParams(context, imageIdParams);
	const { questions } = await readApplicationConfig(guildOf(context).id);
	if (questions.some((question) => question.imageId === imageId)) {
		throw badRequest("A question still shows that picture. Change the question first.");
	}
	if (!(await deleteImage(guildOf(context).id, imageId)))
		throw notFound("image_not_found", "There is no such picture.");
	await auditChange(context, { action: "applications.image.delete", summary: "Deleted an application picture" });
	return context.body(null, 204);
});
