import LocationHelp from "./LocationHelp";

import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Clock3,
  LogIn,
  LogOut,
  MapPin,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  CalendarDays,
  Check,
  ShieldCheck,
  X,
  PencilLine,
  FlaskConical,
  RefreshCw,
  Navigation,
} from "lucide-react";
import { api, client, demo, time, day, distance, locate } from "./api";
import "./style.css";

const types = {
  in: "출근",
  out: "퇴근",
  edit: "정정",
  fallback: "대체 등록",
  gps: "위치 인증",
  pending: "승인 대기",
  approved: "승인 완료",
  auto: "즉시 반영",
  rejected: "반려",
};
const dateLabel = (d) =>
  d.slice(5).replace("-", ".") +
  " (" +
  "일월화수목금토"[new Date(d).getUTCDay()] +
  ")";
const period = (a, b) => {
  if (!a || !b) return "—";
  const n = Math.floor((+new Date(b) - new Date(a)) / 60000);
  return Math.floor(n / 60) + "시간 " + (n % 60) + "분";
};
function Clock({ start }) {
  const [now, set] = useState(new Date());
  useEffect(() => {
    const i = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(i);
  }, []);
  return start ? (
    period(start, now)
  ) : (
    <>
      {time(now)}
      <span>:{time(now, true).slice(-2)}</span>
    </>
  );
}
function Logo() {
  return (
    <strong className="logo">
      <i>
        <Check />
      </i>
      inout
    </strong>
  );
}
function Policy({ cfg: c }) {
  return (
    <article>
      <h2>개인정보 처리방침</h2>
      <small>v2.0 · {c.company || "최초 관리자 등록"}</small>
      <h3>처리 목적과 항목</h3>
      <p>
        회원 가입과 관리자 승인에 이름, 사내 아이디, 계정 식별자, 권한을
        사용합니다. 비밀번호 인증은 Supabase Auth가 처리합니다. 근태 확인을 위해
        근무지, 출퇴근 시각, 인증 결과와 방식, 대체·정정 사유, 변경 전후 기록,
        처리자와 처리 일시, 동의 버전과 일시를 처리합니다. 사유에는 건강 등
        민감한 정보를 적지 마세요.
      </p>
      <h3>보관과 파기</h3>
      <p>
        계정 정보는 재직 중 계정 관리에 사용합니다.{" "}
        {c.days
          ? "근태 기록과 변경 이력의 보유 기간은 수집 후 " +
            c.days +
            "일입니다."
          : "최초 관리자가 직원 초대 전에 근태 기록 보유 기간을 설정합니다."}{" "}
        보유 기간이 끝나거나 처리 목적을 달성하면 관리자가 삭제합니다. 별도
        법령에 따라 보존할 정보는 분리 보관 후 해당 기간이 끝나면 삭제합니다.
      </p>
      <h3>처리 위탁과 접근 권한</h3>
      <p>
        Supabase에서 로그인 인증 및 데이터 보관을 처리하며 DB는 서울 리전을
        사용합니다. Vercel에서 웹 화면을 제공합니다. 직원은 본인 기록을,
        관리자는 가입 승인과 근태 관리에 필요한 직원 기록을 조회합니다. 관리자가
        근무지로 지정한 좌표는 승인된 직원의 기기에 전달됩니다.
      </p>
      <h3>권리 행사와 문의</h3>
      <p>
        열람·정정·삭제·처리정지·동의 철회는{" "}
        {c.contact ? c.contact + " (" + c.mail + ")" : "회사 관리자"}에게 요청할
        수 있습니다. 위치 동의는 내 계정에서도 변경할 수 있습니다.
      </p>
      <h2>개인정보 수집·이용 동의</h2>
      <p>
        위 항목을 계정 관리와 출퇴근 기록 관리에 사용하며 위 보관 기간을
        적용합니다. 동의를 거부할 수 있으며 거부 시 직원 계정을 등록할 수
        없습니다.
      </p>
      <h2>개인위치정보 이용 동의</h2>
      <p>
        실제 출퇴근 버튼을 누르면 기기의 현재 위치를 한 번 확인해 등록 근무지
        반경 200m 이내인지 기기에서 계산합니다. 앱은 직원 좌표를 전송하거나
        보관하지 않습니다. 근무지와 시각, 인증 결과는 위 기간 동안 보관되며 이를
        통해 당시 소재를 추정할 수 있습니다. 위치 동의를 거부하거나 철회해도
        사유를 입력해 대체 등록할 수 있습니다. 기기 위치 권한은 브라우저에서도
        해제할 수 있습니다.
      </p>
    </article>
  );
}
function App() {
  const [currentDay, setDay] = useState(day);
  useEffect(() => {
    const t = setInterval(() => setDay(day()), 15000);
    return () => clearInterval(t);
  }, []);
  const [invite, setInvite] = useState("");
  const [data, set] = useState(null),
    [page, go] = useState("홈"),
    [modal, open] = useState(""),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [toast, say] = useState(""),
    [mock, simulate] = useState(demo),
    [dist, choose] = useState("120"),
    [filter, filterBy] = useState(""),
    [signup, sign] = useState(false),
    [policy, show] = useState(false);
  const { me, cfg, logs = [], requests = [], users = [] } = data || {},
    admin = me?.role === "admin",
    ready = me && me.role !== "pending",
    today = currentDay;
  const name = (id) => users.find((x) => x.id === id)?.name || "관리자";
  const my = logs.filter((x) => x.owner === me?.id && x.mock === mock);
  const histories = requests.filter(
    (x) => x.owner === me?.id && x.mock === mock,
  );
  const dates = [...new Set([...my, ...histories].map((x) => x.day))]
    .sort()
    .reverse()
    .filter((d) => d.startsWith(filter));
  const log = (d, k) => my.find((l) => l.day === d && l.kind === k);
  const a = log(today, "in"),
    b = log(today, "out"),
    kind = a ? "out" : "in",
    pending = histories.find(
      (r) => r.day === today && r.state === "pending" && r.kind === kind,
    );
  const tasks = requests.filter((x) => x.state === "pending");
  const msg = (s) => {
    say(s);
    setTimeout(() => say(""), 3500);
  };
  function popup(m) {
    err("");
    open(m);
  }
  async function run(fn) {
    if (busy) return;
    wait(true);
    err("");
    try {
      await fn();
    } catch (e) {
      err(
        e.message === "Failed to fetch"
          ? "서버 연결을 확인해 주세요."
          : e.message,
      );
    } finally {
      wait(false);
    }
  }
  async function save(action, p, title) {
    const d = await api(
      action,
      action === "record" ? { ...p, revision: cfg.revision } : p,
    );
    set(d);
    popup("");
    if (title) msg(title);
    return d;
  }
  async function refresh() {
    if (!demo && !(await client.auth.getSession()).data.session) {
      go("홈");
      setInvite("");
      open("");
      const { data: notice, error } = await client.rpc("inout_notice");
      set({ notice });
      if (error)
        throw Error(
          "서버의 개인정보 안내를 불러오지 못했습니다. 새로고침해 주세요.",
        );
      return;
    }
    set(await api());
  }
  useEffect(() => {
    run(refresh);
    if (demo) return;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((e) => {
      if (e === "SIGNED_OUT") location.replace("/");
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const update = () => {
      if (!busy && !modal && ready) refresh().catch((e) => err(e.message));
    };
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, [busy, modal, ready]);
  async function record() {
    if (mock) {
      if (+dist > 200 || dist === "deny") return popup("fallback");
    } else {
      if (!me.gps) return popup("gps");
      let coords;
      try {
        coords = await locate();
      } catch (error) {
        return popup({ locationError: error?.code || 2 });
      }
      if (!Number.isFinite(coords.accuracy) || coords.accuracy > 200)
        return popup({ locationError: 2 });
      if (distance(coords, cfg) > 200) return popup("fallback");
    }
    await save(
      "record",
      { kind, mode: "gps", office: cfg.office, mock },
      types[kind] + "이 기록되었습니다.",
    );
  }
  const form = (fn) => (e) => {
    e.preventDefault();
    let f = Object.fromEntries(new FormData(e.currentTarget));
    run(() => fn(f));
  };
  async function auth(f) {
    const id = f.id.trim().toLowerCase();
    if (signup) {
      const res = await fetch(
        import.meta.env.VITE_URL + "/functions/v1/enroll",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_KEY,
          },
          body: JSON.stringify({
            id,
            name: f.name.trim(),
            code: f.code.trim().toLowerCase(),
            password: f.password,
            gps: !!f.gps,
            terms: "2.0",
          }),
        },
      );
      if (!res.ok)
        throw Error((await res.json()).message || "가입에 실패했습니다.");
      sign(false);
    }
    const { error } = await client.auth.signInWithPassword({
      email: id + "@inout.invalid",
      password: f.password,
    });
    if (error) throw Error("아이디와 비밀번호를 확인해 주세요.");
    await refresh();
  }
  async function issueInvite() {
    const { data, error } = await client.rpc("inout_invite");
    if (error) throw error;
    setInvite(data);
  }
  async function fillSite() {
    const form = document.getElementById("worksite");
    try {
      const pos = await locate();
      if (!Number.isFinite(pos.accuracy) || pos.accuracy > 200)
        throw { code: 2 };
      form.elements.lat.value = pos.latitude.toFixed(6);
      form.elements.lng.value = pos.longitude.toFixed(6);
      msg(
        "위치 정확도 ±" +
          Math.ceil(pos.accuracy) +
          "m · 좌표를 확인하고 저장하세요.",
      );
    } catch (e) {
      popup({ locationError: e.code || 2, site: true });
    }
  }
  async function logout() {
    if (!demo) await client.auth.signOut({ scope: "local" });
    location.href = "/?cloud";
  }
  function switchMode(v) {
    simulate(v);
    filterBy("");
    popup("");
    go("홈");
  }
  const footer = (
    <footer>
      <button onClick={() => show(true)}>
        <ShieldCheck /> 개인정보 처리방침 및 이용 동의
      </button>
      <button
        onClick={() => (location.href = demo ? "/?cloud" : "/?local-demo")}
      >
        {demo
          ? "Supabase 로그인 ↗"
          : import.meta.env.DEV
            ? "로컬 체험으로"
            : ""}
      </button>
    </footer>
  );
  const account = !data ? (
    <p>불러오는 중…</p>
  ) : !me ? (
    <form onSubmit={form(auth)}>
      <h2>{signup ? "초대 코드로 가입" : "직원 로그인"}</h2>
      <p>{data.notice?.company || "사내 출퇴근 관리"}</p>
      {signup && (
        <>
          <label>
            초대 코드
            <input
              type="password"
              name="code"
              autoComplete="off"
              required
              placeholder="직원 초대 코드 또는 최초 관리자 코드"
            />
          </label>
          <label>
            이름
            <input name="name" autoComplete="name" required maxLength="30" />
          </label>
        </>
      )}
      <label>
        사내 아이디
        <input
          required
          name="id"
          autoCapitalize="none"
          autoComplete="username"
          pattern="[A-Za-z0-9][A-Za-z0-9._\-]{3,31}"
          title="영문 또는 숫자로 시작하는 4~32자 아이디"
          placeholder="영문 또는 숫자로 시작하는 4~32자"
        />
      </label>
      <label>
        비밀번호
        <input
          name="password"
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          required
          minLength="10"
          maxLength="72"
          placeholder="10자 이상"
        />
      </label>
      {signup && (
        <>
          <button type="button" onClick={() => show(true)}>
            개인정보 처리방침과 동의서 보기
          </button>
          <label>
            <input type="checkbox" required />
            개인정보 수집·이용 동의 (필수)
          </label>
          <label>
            <input type="checkbox" name="gps" />
            개인위치정보 이용 동의 (선택)
          </label>
          <small>
            직원은 가입 후 관리자가 승인하면 출퇴근을 기록할 수 있습니다.
          </small>
        </>
      )}
      <button className="primary" disabled={busy || !data.notice}>
        {signup ? "가입하기" : "로그인"}
      </button>
      <button
        type="button"
        onClick={() => {
          err("");
          sign(!signup);
        }}
      >
        {signup ? "로그인으로 돌아가기" : "초대 코드로 회원가입"}
      </button>
    </form>
  ) : (
    <>
      <h2>가입 승인 대기 중</h2>
      <p>{me.name}님, 관리자가 승인하면 이용할 수 있습니다.</p>
      <button onClick={() => run(refresh)}>승인 상태 확인</button>
    </>
  );
  function history(r, review = false) {
    return (
      <div key={r.id} className="item">
        <div>
          <b>
            {review ? name(r.owner) + " · " : ""}
            {dateLabel(r.day)} {types[r.kind]} {types[r.mode]}
          </b>{" "}
          <em>{types[r.state]}</em>
          <p>
            {r.mock ? "모의 · " : ""}
            {r.old ? time(r.old) + " → " : ""}
            {time(r.at)} · {r.reason}
          </p>
          <small>
            신청 {day(new Date(r.created))} {time(r.created)}{" "}
            {r.decided &&
              " / " +
                (r.state === "auto" ? "자동 처리" : name(r.reviewer)) +
                " " +
                day(new Date(r.decided)) +
                " " +
                time(r.decided)}{" "}
            {r.note}
          </small>
        </div>
        {review && r.state === "pending" && (
          <button className="mini" onClick={() => popup({ review: r })}>
            처리
          </button>
        )}
      </div>
    );
  }
  const empty = <p className="empty">표시할 기록이 없습니다.</p>;
  const records = (
    <section className="card records">
      <div className="row">
        <h2>{page === "홈" ? "최근 출퇴근 기록" : "출퇴근 기록"}</h2>
        {page === "홈" ? (
          <button onClick={() => go("기록")}>
            전체 보기 <ChevronRight />
          </button>
        ) : (
          <button className="mini" onClick={() => popup({ edit: today })}>
            정정 신청
          </button>
        )}
      </div>
      {page !== "홈" && (
        <input
          aria-label="조회 월"
          type="month"
          value={filter}
          onChange={(e) => filterBy(e.target.value)}
        />
      )}
      <div className="grid head">
        <span>날짜</span>
        <span>출근</span>
        <span>퇴근</span>
        <span>근무 시간</span>
        <span>상태</span>
        <span>정정</span>
      </div>
      {!dates.length && empty}
      {dates.slice(0, page === "홈" ? 5 : undefined).map((d) => {
        const i = log(d, "in"),
          o = log(d, "out"),
          q = histories.find((x) => x.day === d && x.state === "pending"),
          m = [i?.mode, o?.mode];
        return (
          <div key={d} className="grid">
            <b>{dateLabel(d)}</b>
            <span>{time(i?.at)}</span>
            <span>{time(o?.at)}</span>
            <span>{period(i?.at, o?.at)}</span>
            <span>
              <em className={q ? "amber" : o ? "green" : ""}>
                {q
                  ? "승인 대기"
                  : m.includes("fallback")
                    ? "대체 등록"
                    : m.includes("edit")
                      ? "정정"
                      : o
                        ? "정상"
                        : i
                          ? "근무 중"
                          : "반려"}
              </em>
            </span>
            <button aria-label={d + " 정정"} onClick={() => popup({ edit: d })}>
              <PencilLine />
            </button>
          </div>
        );
      })}
    </section>
  );
  return (
    <>
      <header>
        <div className="bar">
          <button onClick={() => go("홈")}>
            <Logo />
          </button>
          {ready && (
            <>
              <nav>
                {["홈", "기록", "신청 내역", ...(admin ? ["관리자"] : [])].map(
                  (x, i) => (
                    <button
                      key={x}
                      className={page === x ? "active" : ""}
                      onClick={() => {
                        go(x);
                        filterBy("");
                      }}
                    >
                      {["홈", "출퇴근 기록", "신청 내역", "관리자"][i]}
                    </button>
                  ),
                )}
              </nav>
              <div className="right">
                {demo && data.mock && (
                  <button className="mode" onClick={() => popup("test")}>
                    <FlaskConical />
                    {mock ? "모의 인증" : "실제 위치"} <ChevronDown />
                  </button>
                )}
                <button onClick={() => popup("account")}>
                  <i className="avatar">{me.name.slice(-2)}</i>
                  <b>{me.name}</b>
                  <ChevronDown />
                </button>
              </div>
            </>
          )}
        </div>
      </header>
      {!ready ? (
        <main className="login card">
          {account}
          {cfg && <button onClick={logout}>로그아웃</button>}
          {footer}
        </main>
      ) : (
        <main>
          <div className="row heading">
            <h1>
              {page === "홈"
                ? "오늘의 근무"
                : page === "기록"
                  ? "출퇴근 기록"
                  : page === "관리자"
                    ? "관리자 설정"
                    : page}
            </h1>
            <button
              onClick={() =>
                run(async () => {
                  await refresh();
                  msg("최신 기록으로 업데이트했습니다.");
                })
              }
            >
              <RefreshCw /> 새로고침
            </button>
          </div>
          {!cfg.office && page !== "관리자" && (
            <section className="card setup">
              <h2>근무지를 등록해 주세요</h2>
              <p>
                근무지와 회사 정보를 저장한 뒤 직원 초대와 출퇴근이 가능합니다.
              </p>
              {admin && (
                <button className="primary" onClick={() => go("관리자")}>
                  근무지 등록
                </button>
              )}
            </section>
          )}
          {page === "홈" && (
            <div className="top">
              <section className="hero">
                <div className="date">
                  <CalendarDays />
                  {new Date().toLocaleDateString("ko-KR", {
                    timeZone: "Asia/Seoul",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    weekday: "long",
                  })}
                </div>
                <div className="clock">
                  <Clock />
                </div>
                <div className="place">
                  <MapPin />
                  {cfg.office || "근무지 미등록"}
                  <span>반경 200m</span>
                </div>
                <button
                  className="primary punch"
                  disabled={!cfg.office || busy || !!b || !!pending}
                  onClick={() => run(record)}
                >
                  {b ? <Check /> : a ? <LogOut /> : <LogIn />}
                  {b
                    ? "퇴근 완료"
                    : pending
                      ? "승인 대기"
                      : types[kind] + "하기"}
                </button>
              </section>
              <section className="card summary">
                <div className="row">
                  <h2>근무 현황</h2>
                  <em className={a ? "green" : "gray"}>
                    ● &nbsp;
                    {pending
                      ? "승인 대기"
                      : b
                        ? "퇴근 완료"
                        : a
                          ? "근무 중"
                          : "출근 전"}
                  </em>
                </div>
                {[
                  [LogIn, "출근 시간", time(a?.at)],
                  [LogOut, "퇴근 시간", time(b?.at)],
                  [
                    Clock3,
                    "근무 시간",
                    a ? (
                      b ? (
                        period(a.at, b.at)
                      ) : (
                        <Clock start={a.at} />
                      )
                    ) : (
                      "0시간 0분"
                    ),
                  ],
                ].map(([Icon, label, t], i) => (
                  <div className={"stat s" + i} key={label}>
                    <i>
                      <Icon />
                    </i>
                    {label}
                    <strong>{t}</strong>
                  </div>
                ))}
              </section>
            </div>
          )}
          {["홈", "기록"].includes(page) && records}
          {page === "신청 내역" && (
            <section className="card">
              <h2>대체 등록 및 정정 이력</h2>
              {histories.length ? histories.map((x) => history(x)) : empty}
            </section>
          )}
          {page === "관리자" && admin && (
            <>
              <section className="card">
                <h2>
                  가입 및 근태 승인 ·{" "}
                  {tasks.length +
                    users.filter((u) => u.role === "pending").length}
                </h2>
                {cfg.office && !demo && (
                  <div className="setup">
                    <button
                      className="mini"
                      disabled={busy}
                      onClick={() => run(issueInvite)}
                    >
                      직원 초대 코드 발급
                    </button>
                    <small>
                      직원 한 명에게만 전달하세요. 24시간 동안 한 번만 사용
                      가능하며 새로 발급하면 이전 미사용 코드가 만료됩니다.
                    </small>
                    {invite && (
                      <>
                        <input
                          aria-label="발급된 초대 코드"
                          readOnly
                          value={invite}
                          onFocus={(e) => e.target.select()}
                        />
                        <button
                          onClick={() =>
                            run(async () => {
                              await navigator.clipboard.writeText(invite);
                              msg("복사했습니다.");
                            })
                          }
                        >
                          코드 복사
                        </button>
                      </>
                    )}
                  </div>
                )}
                {users.map((u) => (
                  <div key={u.id} className="item">
                    <span>
                      {u.name} · {u.email}
                    </span>
                    {u.role === "pending" ? (
                      <button
                        className="mini"
                        onClick={() =>
                          run(() =>
                            save("approveUser", { id: u.id }, "가입 승인 완료"),
                          )
                        }
                      >
                        가입 승인
                      </button>
                    ) : (
                      <small>{u.role === "admin" ? "관리자" : "직원"}</small>
                    )}
                  </div>
                ))}
                {tasks.map((x) => history(x, true))}
              </section>
              <section className="card">
                <form
                  id="worksite"
                  onSubmit={form((f) =>
                    save(
                      "config",
                      {
                        ...f,
                        lat: +f.lat,
                        lng: +f.lng,
                        days: +f.days,
                        edit: !!f.edit,
                        fallback: !!f.fallback,
                      },
                      "설정을 저장했습니다.",
                    ),
                  )}
                >
                  <h2>승인 정책</h2>
                  {["fallback", "edit"].map((x) => (
                    <label key={x}>
                      <input type="checkbox" name={x} defaultChecked={cfg[x]} />
                      {types[x]} 시 관리자 승인 필요
                    </label>
                  ))}
                  <small>
                    해제하면 새 신청부터 즉시 반영합니다. 기존 대기 건은
                    유지됩니다.
                  </small>
                  <h2>근무지 및 개인정보 설정</h2>
                  <p>
                    직원이 출퇴근할 근무지 한 곳을 등록하세요. 좌표를 직접
                    입력하거나 현장에서 현재 위치를 불러오세요. 저장한 좌표가
                    반경 200m의 중심으로 직원에게 공유됩니다.
                  </p>
                  <button
                    type="button"
                    className="mini"
                    disabled={busy}
                    onClick={() => run(fillSite)}
                  >
                    <MapPin />
                    현재 위치로 좌표 채우기
                  </button>
                  <div className="fields">
                    {Object.entries({
                      office: "근무지명",
                      lat: "위도",
                      lng: "경도",
                      company: "회사명",
                      contact: "개인정보 보호책임자",
                      mail: "문의 이메일",
                      days: "근태 기록 보유 기간(일)",
                    }).map(([k, l]) => (
                      <label key={k}>
                        {l}
                        <input
                          name={k}
                          defaultValue={cfg[k] ?? ""}
                          min={
                            k === "lat"
                              ? -90
                              : k === "lng"
                                ? -180
                                : k === "days"
                                  ? 1
                                  : undefined
                          }
                          max={
                            k === "lat"
                              ? 90
                              : k === "lng"
                                ? 180
                                : k === "days"
                                  ? 3650
                                  : undefined
                          }
                          required
                          type={
                            k === "mail"
                              ? "email"
                              : ["lat", "lng", "days"].includes(k)
                                ? "number"
                                : "text"
                          }
                          step={k === "days" ? 1 : "any"}
                          maxLength="80"
                        />
                      </label>
                    ))}
                  </div>
                  <button className="primary">설정 저장</button>
                </form>
              </section>
              <section className="card">
                <h2>직원별 출퇴근 기록 · {mock ? "모의" : "실제"}</h2>
                {logs
                  .filter((l) => l.mock === mock)
                  .map((l) => (
                    <div className="item" key={l.id}>
                      <span>
                        {name(l.owner)} · {l.day} {types[l.kind]} {time(l.at)}
                      </span>
                      <small>
                        {types[l.mode]} · {l.office}
                      </small>
                    </div>
                  ))}
              </section>
              <section className="card">
                <h2>처리 이력</h2>
                {requests
                  .filter((r) => r.state !== "pending")
                  .map((x) => history(x, true))}
              </section>
            </>
          )}
          {footer}
        </main>
      )}
      {modal?.locationError && (
        <LocationHelp
          issue={modal.locationError}
          onClose={() => popup("")}
          onFallback={modal.site ? undefined : () => popup("fallback")}
          onRetry={() => {
            popup("");
            run(modal.site ? fillSite : record);
          }}
        />
      )}
      {modal && !modal.locationError && (
        <div className="shade">
          <section className="card box" role="dialog">
            <button
              className="close"
              aria-label="닫기"
              onClick={() => popup("")}
            >
              <X />
            </button>
            {modal === "account" && (
              <>
                <h2>
                  {me.name} · {admin ? "관리자" : "직원"}
                </h2>
                <p>{demo ? "로컬 체험 · 테스트 데이터만 사용" : me.email}</p>
                {demo ? (
                  <>
                    <button
                      className="primary"
                      onClick={() => {
                        sessionStorage.boss = admin ? "no" : "yes";
                        location.reload();
                      }}
                    >
                      {admin ? "직원" : "관리자"} 화면으로 전환
                    </button>
                    <button onClick={() => (location.href = "/?cloud")}>
                      Supabase 로그인 <ArrowRight />
                    </button>
                  </>
                ) : (
                  <button onClick={logout}>로그아웃</button>
                )}
                <button onClick={() => popup("gps")}>
                  위치 동의 관리 · {me.gps ? "동의" : "미동의"}
                </button>
                <button onClick={() => show(true)}>
                  개인정보 처리방침 및 이용 동의
                </button>
                {data.consents?.map((c) => (
                  <small key={c.stamp}>
                    {day(new Date(c.stamp))} {time(c.stamp)} · v{c.version} ·
                    위치 {c.gps ? "동의" : "미동의"}
                  </small>
                ))}
              </>
            )}
            {modal === "gps" && (
              <>
                <h2>개인위치정보 이용 동의</h2>
                <p>
                  출퇴근 시 한 번만 현재 위치로 200m 이내 여부를 계산합니다.
                  직원 좌표는 저장하거나 전송하지 않습니다. 근무지와 시각,
                  결과는 수집 후 {cfg.days}일 동안 보관합니다. 거부해도 대체
                  등록할 수 있습니다.
                </p>
                <button onClick={() => show(true)}>
                  동의서 전문 보기 <ChevronRight />
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    run(() =>
                      save(
                        "gps",
                        { gps: !me.gps },
                        me.gps
                          ? "동의를 철회했습니다."
                          : "동의했습니다. 출퇴근 버튼을 다시 눌러 주세요.",
                      ),
                    )
                  }
                >
                  {me.gps ? "동의 철회" : "위치 이용 동의"}
                </button>
                {!me.gps && (
                  <button onClick={() => popup("fallback")}>
                    동의하지 않고 대체 등록
                  </button>
                )}
              </>
            )}
            {demo && modal === "test" && (
              <>
                <h2>위치 인증 방식</h2>
                <p>모의 기록은 실제 위치 인증 기록과 분리됩니다.</p>
                <label>
                  모의 위치
                  <select value={dist} onChange={(e) => choose(e.target.value)}>
                    {["120", "200", "201", "deny"].map((x) => (
                      <option value={x} key={x}>
                        {x === "deny" ? "위치 권한 거부" : x + "m"}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="primary" onClick={() => switchMode(true)}>
                  모의 인증 사용
                </button>
                <button onClick={() => switchMode(false)}>
                  실제 위치 사용 <Navigation />
                </button>
                {demo && (
                  <button
                    onClick={() => {
                      if (confirm("로컬 체험 기록을 모두 초기화할까요?"))
                        run(() => save("reset", {}, "초기화 완료"));
                    }}
                  >
                    로컬 체험 초기화
                  </button>
                )}
              </>
            )}
            {(modal === "fallback" || modal.edit) && (
              <form
                onSubmit={form(async (f) => {
                  let mode = modal.edit ? "edit" : "fallback";
                  const d = await save("record", { kind, ...f, mock, mode });
                  msg(types[d.requests[0].state]);
                })}
              >
                <h2>
                  {modal.edit ? "출퇴근 기록 정정" : types[kind] + " 대체 등록"}
                </h2>
                {modal.edit ? (
                  <>
                    <label>
                      날짜
                      <input
                        name="day"
                        type="date"
                        required
                        max={today}
                        defaultValue={modal.edit}
                      />
                    </label>
                    <label>
                      구분
                      <select name="kind">
                        <option value="in">출근</option>
                        <option value="out">퇴근</option>
                      </select>
                    </label>
                    <label>
                      변경 시각
                      <input name="time" type="time" required />
                    </label>
                  </>
                ) : (
                  <p>
                    근무지 반경 200m 이내임을 확인하지 못했습니다. 서버에 제출한
                    시각을 기록합니다.
                  </p>
                )}
                <label>
                  사유
                  <textarea
                    name="reason"
                    maxLength="200"
                    required
                    placeholder="민감한 개인정보는 제외해 주세요."
                  />
                </label>
                <button className="primary">
                  {cfg[modal.edit ? "edit" : "fallback"]
                    ? "승인 요청"
                    : "즉시 등록"}
                </button>
              </form>
            )}
            {modal.review && (
              <form
                onSubmit={form((f) =>
                  save(
                    "decide",
                    {
                      id: modal.review.id,
                      ok: f.result === "yes",
                      note: f.note,
                    },
                    "처리했습니다.",
                  ),
                )}
              >
                <h2>신청 처리 · {name(modal.review.owner)}</h2>
                {history(modal.review)}
                <select name="result">
                  <option value="yes">승인</option>
                  <option value="no">반려</option>
                </select>
                <input name="note" placeholder="처리 의견" maxLength="200" />
                <button className="primary">처리 확정</button>
              </form>
            )}
          </section>
        </div>
      )}
      {policy && (
        <div className="shade">
          <section className="card box">
            <button
              className="close"
              aria-label="닫기"
              onClick={() => show(false)}
            >
              <X />
            </button>
            <Policy cfg={cfg || data?.notice || {}} />
            <button className="primary" onClick={() => show(false)}>
              닫기
            </button>
          </section>
        </div>
      )}
      {(error || toast || busy) && (
        <button
          className="notice"
          role="status"
          onClick={() => {
            err("");
            say("");
          }}
        >
          {error || toast || "처리 중…"}
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
