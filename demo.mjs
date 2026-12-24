import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
export const employee = "10000000-0000-4000-8000-000000000001",
  admin = "10000000-0000-4000-8000-000000000002";
export async function createDemo() {
  const db = new PGlite();
  for (const f of ["local.sql", "supabase/setup.sql"])
    await db.exec(fs.readFileSync(f, "utf8"));
  await db.exec(`set timezone='Asia/Seoul';
update attendance.options set mock=true, config='{"office":"서울 본사","lat":37.5665,"lng":126.978,"fallback":true,"edit":true,"company":"개발","contact":"운영자","mail":"dev@example.invalid","days":30,"revision":1,"radius":200,"address":""}';
insert into auth.users values('${employee}','min@example.invalid'),('${admin}','admin@example.invalid'),(gen_random_uuid(),'new@example.invalid');
insert into attendance.people(id,email,name,role,terms,accepted)
select id,email,case when id='${employee}' then '김민지' when id='${admin}' then '이현우' else '박서준' end,
case when id='${employee}' then 'member' when id='${admin}' then 'admin' else 'pending' end,'1.0',now() from auth.users;
insert into attendance.logs(owner,day,kind,at,office,mode,mock)
select '${employee}',current_date-i,k,current_date-i+t+(case when k='in' then (i*7)%13 else (i*11)%29 end)*interval '1 minute','서울 본사','gps',true from generate_series(1,15)i cross join (values('in',time '08:49'),('out',time '18:02'))v(k,t)
where extract(isodow from current_date-i)<6;`);
  return db;
}
export async function call(db, user, action, p = {}) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid',$1,true)", [user]);
    await tx.exec("set local role authenticated");
    return (
      await tx.query("select public.inout($1,$2) as data", [
        action,
        JSON.stringify(p),
      ])
    ).rows[0].data;
  });
}
export function demoPlugin() {
  let db;
  return {
    name: "mock-attendance",
    configureServer(server) {
      server.middlewares.use("/demo-api", async (req, res) => {
        try {
          if (req.method !== "POST" || req.headers["x-demo"] !== "1")
            throw Error("테스트 요청 오류");
          let body = "";
          for await (const x of req) {
            body += x;
            if (body.length > 5000) throw Error("요청 한도 초과");
          }
          let { boss, action, p } = JSON.parse(body);
          if (action === "reset") {
            if (db) await (await db).close();
            db = null;
            action = "read";
          }
          db ??= createDemo();
          res.end(
            JSON.stringify(
              await call(await db, boss ? admin : employee, action, p),
            ),
          );
        } catch (e) {
          res.end(JSON.stringify({ error: e.message }));
        }
      });
    },
  };
}
