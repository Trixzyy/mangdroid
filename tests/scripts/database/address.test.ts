import {
	onDatabase,
	placeOf,
	readAddress,
	settingIn,
	withoutSecrets,
	withSetting,
} from "../../../scripts/database/address";

const ATLAS = "mongodb+srv://bot:s3cr%23t@cluster0.abcde.mongodb.net/mango?retryWrites=true&w=majority";

describe("reading an address", () => {
	it("tells the login, the server and the database apart, with a password nobody encoded", () => {
		expect(readAddress("mongodb://bot:p@ss/w?rd@db.example:27017/mango")).toMatchObject({
			login: "bot:p@ss/w?rd",
			hosts: "db.example:27017",
			database: "mango",
		});
	});

	it("takes the database MongoDB takes when none is named", () => {
		expect(readAddress("mongodb://127.0.0.1:27017")).toMatchObject({ login: null, database: "test" });
	});

	it("refuses what is not an address", () => {
		expect(readAddress("postgres://db")).toBeNull();
	});
});

describe("pointing an address at another database", () => {
	it("goes on checking the login where it was checked before", () => {
		expect(onDatabase("mongodb://bot:pw@db.example/mango", "copy")).toBe(
			"mongodb://bot:pw@db.example/copy?authSource=mango",
		);
	});

	it("leaves Atlas to say where its logins are", () => {
		expect(onDatabase(ATLAS, "copy")).toBe(
			"mongodb+srv://bot:s3cr%23t@cluster0.abcde.mongodb.net/copy?retryWrites=true&w=majority",
		);
	});
});

describe("saying where a database is", () => {
	it("names the server and the database and nothing of the login", () => {
		expect(placeOf(ATLAS)).toBe("cluster0.abcde.mongodb.net · mango");
	});

	it("hides the address and the password, encoded or not, in what a program printed", () => {
		const said = withoutSecrets(`auth of bot:s3cr%23t with s3cr#t failed at ${ATLAS} and mongodb://x:y@z/`, [ATLAS]);
		expect(said).not.toMatch(/s3cr|mongodb/);
	});
});

describe("changing one setting of a .env file", () => {
	const text = "# mine\nMONGODB_URI=old # note\r\nexport LOG_LEVEL = info\n#MONGODB_URI=no\n";

	it("keeps every other line and comment as it was", () => {
		expect(withSetting(text, "LOG_LEVEL", "debug")).toBe(text.replace("export LOG_LEVEL = info", "LOG_LEVEL=debug"));
		expect(settingIn(withSetting(text, "MONGODB_URI", ATLAS), "MONGODB_URI")).toBe(ATLAS);
	});

	it("changes the last of two, because that is the one that counts", () => {
		expect(settingIn(withSetting("A=1\nA=2\n", "A", "3"), "A")).toBe("3");
	});

	it("adds one that is missing, and takes one out", () => {
		expect(withSetting("A=1", "B", "2")).toBe("A=1\nB=2\n");
		expect(withSetting("A=1\nB=2\n", "A", null)).toBe("B=2\n");
	});

	it("does not read a $ in a value as anything but a $", () => {
		expect(withSetting("A=1\n", "A", "$&$1")).toBe("A=$&$1\n");
	});
});
