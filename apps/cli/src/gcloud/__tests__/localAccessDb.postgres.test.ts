import { execFileSync } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildDropReadonlyRoleSql,
  buildReadonlyRoleSql,
} from "../localAccessDb";

// Opt in with CATLADDER_TEST_POSTGRES_IMAGE=postgres:17. Uses a disposable
// database and a non-superuser with CREATEROLE, like a Cloud SQL app user.
const image = process.env.CATLADDER_TEST_POSTGRES_IMAGE;
describe.skipIf(!image)("local access SQL against PostgreSQL", () => {
  let container: string;
  const sql = (user: string, query: string) =>
    execFileSync(
      "docker",
      [
        "exec",
        "-i",
        container,
        "psql",
        "-X",
        "-At",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        user,
        "-d",
        "appdb",
      ],
      { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();

  beforeAll(async () => {
    container = execFileSync(
      "docker",
      ["run", "--rm", "-d", "-e", "POSTGRES_HOST_AUTH_METHOD=trust", image!],
      { encoding: "utf8" },
    ).trim();
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        execFileSync(
          "docker",
          [
            "exec",
            container,
            "pg_isready",
            "-h",
            "127.0.0.1",
            "-U",
            "postgres",
          ],
          { stdio: "ignore" },
        );
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    execFileSync(
      "docker",
      [
        "exec",
        "-i",
        container,
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
      ],
      {
        input:
          "CREATE ROLE app LOGIN CREATEROLE CREATEDB NOSUPERUSER NOREPLICATION;\nCREATE DATABASE appdb OWNER app;",
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    sql(
      "app",
      "CREATE TABLE existing (id integer); INSERT INTO existing VALUES (1);",
    );
  }, 60000);

  afterAll(() => {
    if (container)
      execFileSync("docker", ["stop", container], { stdio: "ignore" });
  }, 30000);

  it("provisions with CREATEROLE, preserves SELECT defaults, denies writes and isolates removal", () => {
    const role = "catladder_test_readonly_dev";
    const other = "catladder_test_readonly_stage";
    const provision = (name: string) =>
      buildReadonlyRoleSql({
        role: name,
        password: "test-only",
        database: "appdb",
        appUser: "app",
      });
    expect(
      sql("app", "SELECT rolsuper FROM pg_roles WHERE rolname = current_user"),
    ).toBe("f");
    sql("app", provision(role));
    sql("app", provision(role));
    sql("app", provision(other));
    expect(sql(role, "SELECT * FROM existing")).toBe("1");
    expect(sql(role, "SHOW default_transaction_read_only")).toBe("on");
    sql(
      "app",
      "CREATE TABLE future (id integer); INSERT INTO future VALUES (2);",
    );
    expect(sql(role, "SELECT * FROM future")).toBe("2");
    for (const query of [
      "INSERT INTO existing VALUES (3)",
      "UPDATE existing SET id = 4",
      "DELETE FROM existing",
    ]) {
      expect(() =>
        sql(role, `SET default_transaction_read_only = off; ${query}`),
      ).toThrow(/permission denied/);
    }
    expect(
      sql(
        "app",
        `SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication FROM pg_roles WHERE rolname = '${role}'`,
      ),
    ).toBe("f");
    sql("app", buildDropReadonlyRoleSql({ role, appUser: "app" }));
    expect(
      sql("app", `SELECT count(*) FROM pg_roles WHERE rolname = '${role}'`),
    ).toBe("0");
    expect(sql(other, "SELECT * FROM existing")).toBe("1");
    sql("app", buildDropReadonlyRoleSql({ role, appUser: "app" }));
  });
});
