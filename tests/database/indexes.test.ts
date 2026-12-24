import mongoose from "mongoose";
import { buildIndexes } from "@database/indexes.util";
import { GuildPrefix as Prefix } from "@database/models/prefix.schema";
import { describeWithMongo } from "@tests/helpers/mongo";

const warn = jest.fn();
const logger = { warn };

describeWithMongo("buildIndexes", () => {
	afterEach(() => Object.assign(Prefix, { $init: undefined }));

	/** Mongoose says nothing when an index fails, and without a unique one a server can end up with two records. */
	it("says which collection could not have its unique index", async () => {
		const collection = mongoose.connection.collection(Prefix.collection.name);
		await collection.dropIndexes();
		await collection.insertMany([{ guildId: "1" }, { guildId: "1" }]);
		Object.assign(Prefix, { $init: undefined });

		await buildIndexes(logger);
		await collection.deleteMany({});
		await Prefix.syncIndexes();

		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ collection: Prefix.collection.name }),
			expect.stringContaining("Could not build an index"),
		);
	});

	it("lets the bot log in when the database cannot finish an index", async () => {
		Object.assign(Prefix, { $init: new Promise(() => undefined) });
		await buildIndexes(logger, 10);

		expect(warn).toHaveBeenCalledWith(expect.stringContaining("still building"));
	});
});
