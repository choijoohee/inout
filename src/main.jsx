import Schedule from "./Schedule";
import Leave, {confirmed,leaveName,needsLeaveApproval} from "./Leave";
import Alerts, { disconnect } from "./Alerts";
import LocationHelp from "./LocationHelp";
import Worksite from "./Worksite.jsx";
import { workRadius, withinWorkRadius } from "./worksite-config.js";

import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Clock3,
  LogIn,
  LogOut,
  MapPin,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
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
import { shiftMonth, recordDates } from "./month.js";

const types = {
  in: "출근",
  out: "퇴근",
  edit: "정정",
  fallback: "대체 등록",
  gps: "위치 인증",
  auto_checkout: "자동 퇴근",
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
        근무지로 지정한 좌표는 승인된 직원의 기기에 전달됩니다. 관리자 근무지 설정에서 네이버 지도를 사용하면 검색 주소와 선택한 근무지 좌표가 네이버 지도에 전달될 수 있습니다.
      </p>
      <h3>알림</h3>
      <p>
        알림 내역은 30일 보관합니다. 출퇴근 알림을 설정하면 선택한 요일과 시각을
        저장합니다. 푸시 알림은 동의한 기기에만 전송하며 구독 주소와 키는 알림을
        끄거나 로그아웃할 때 삭제합니다. 전송을 위해 브라우저의 푸시 서비스를
        이용합니다.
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
        출퇴근 버튼을 누르면 현재 위치를 확인합니다. 측정이 불안정하면 약 20초
        안에 최대 4회까지 측정해 등록 근무지의 설정된 허용 반경 이내인지 기기에서
        계산합니다. 앱은 직원 좌표를 전송하거나 보관하지 않습니다. 근무지와
        시각, 인증 결과는 위 기간 동안 보관되며 이를 통해 당시 소재를 추정할 수
        있습니다. 위치 동의를 거부하거나 철회해도 사유를 입력해 대체 등록할 수
        있습니다. 기기 위치 권한은 브라우저에서도 해제할 수 있습니다.
      </p>
    </article>
  );
}
class ScreenBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.dismiss)
      return (
        <div className="shade">
          <section className="card box" role="alert">
            <h2>위치 안내를 표시하지 못했습니다</h2>
            <button className="primary" onClick={this.props.dismiss}>
              닫고 돌아가기
            </button>
            {this.props.alternative && (
              <button onClick={this.props.alternative}>
                위치 인증 없이 대체 등록
              </button>
            )}
          </section>
        </div>
      );
    return (
      <main className="login card" role="alert">
        <h2>화면을 불러오지 못했습니다</h2>
        <p>앱을 다시 열고 오늘의 근무 기록을 확인해 주세요.</p>
        <button
          className="primary"
          onClick={() => location.replace("/?reload=" + Date.now())}
        >
          다시 열기
        </button>
      </main>
    );
  }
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
    [adminTab, selectAdmin] = useState(null),
    [modal, open] = useState(""),
    [error, err] = useState(""),
    [busy, wait] = useState(false),
    [toast, say] = useState(""),
    [mock, simulate] = useState(demo),
    [dist, choose] = useState("120"),
    [filter, filterBy] = useState(null),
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
  const month = filter || today.slice(0, 7);
  const approvedLeave=(data?.leave?.items||[]).filter(x=>x.owner===me?.id&&confirmed(x));
  const dates = recordDates(my, page==="기록"?[...histories,...approvedLeave]:histories, page === "기록" ? month : null);
  const log = (d, k) => my.find((l) => l.day === d && l.kind === k);
  const a = log(today, "in"),
    b = log(today, "out"),
    awaitingIn = !a && histories.find(
      (r) => r.day === today && r.kind === "in" && !r.old && r.state === "pending",
    ),
    kind = a || awaitingIn ? "out" : "in",
    pending = histories.find(
      (r) => r.day === today && r.state === "pending" && r.kind === kind,
    );
  const closedDays = new Set(my.filter((l) => l.kind === "out").map((l) => l.day));
  for (const r of histories) {
    if (r.kind === "out" && r.state === "pending") closedDays.add(r.day);
  }
  const missing = kind === "in" && my.find(
    (l) => l.kind === "in" && l.day < today && !closedDays.has(l.day),
  );
  const tasks = requests.filter((x) => x.state === "pending");
  const panel = adminTab ?? (cfg?.office ? "승인" : "설정");
  const roles = { admin: "관리자", member: "직원", temporary: "임시직원" };
  const applicants = users.filter((u) => u.role === "pending");
  const pendingApprovals = tasks.length + applicants.length +
    (data?.leave?.items.filter(needsLeaveApproval).length ?? 0);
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
      return await fn();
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
    // Refresh an open page while the midnight job closes yesterday's shift.
    const timer = missing && missing.day === day(new Date(Date.now() - 86400000))
      ? setInterval(update, 15000) : null;
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [busy, modal, ready, missing?.day, today]);
  const [settingsHost, setSettingsHost] = useState(null);
  const worksiteRef = useRef(null);
  const [locating, progress] = useState("");
  async function measure() {
    try {
      return await locate(progress);
    } finally {
      progress("");
    }
  }
  async function record() {
    if (mock) {
      if (dist === "deny" || !withinWorkRadius(+dist, cfg)) return popup("fallback");
    } else {
      if (!me.gps) return popup("gps");
      let coords;
      try {
        coords = await measure();
      } catch (error) {
        return popup({
          locationError: error?.code || 2,
          meters: error?.meters,
        });
      }
      if (!withinWorkRadius(distance(coords, cfg), cfg)) return popup("fallback");
    }
    const result = await save("record", { kind, mode: "gps", office: cfg.office, mock });
    msg(result.requests.some((r) => r.owner === me.id && r.mock === mock &&
      r.day === today && r.kind === kind && r.state === "pending")
      ? "퇴근 신청이 접수되었습니다."
      : types[kind] + "이 기록되었습니다.");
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
    try {
      const pos = await measure();
      worksiteRef.current?.setLocation(pos.latitude, pos.longitude);
      msg(
        "위치 정확도 ±" +
          Math.ceil(pos.accuracy) +
          "m · 좌표를 확인하고 저장하세요.",
      );
    } catch (e) {
      popup({ locationError: e.code || 2, meters: e.meters, site: true });
    }
  }
  async function logout() {
    if (!demo) {
      await disconnect().catch(() => {});
      await client.auth.signOut({ scope: "local" });
    }
    location.href = "/?cloud";
  }
  function switchMode(v) {
    simulate(v);
    filterBy(null);
    popup("");
    go("홈");
  }
  const alerts = me && !demo && (
    <Alerts
      key={me.id}
      settingsHost={settingsHost}
      me={me}
      navigate={(dest) =>
        run(async () => {
          await refresh();
          filterBy(null);
          selectAdmin(null);
          go(dest === "신청 내역" ? "기록" : dest);
        })
      }
    />
  );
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
    const needsIn = review && r.kind === "out" && r.state === "pending" &&
      requests.some((x) => x.owner === r.owner && x.mock === r.mock && x.day === r.day &&
        x.kind === "in" && !x.old && x.state === "pending");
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
        {needsIn && <small>출근 신청을 먼저 처리해 주세요.</small>}
        {review && !needsIn && r.state === "pending" && (
          <button className="mini" onClick={() => popup({ review: r })}>
            처리
          </button>
        )}
      </div>
    );
  }
  const empty = <p className="empty">표시할 기록이 없습니다.</p>;
  const records = (
    <section className="card records" data-home={page === "홈"}>
      <div className="row">
        <h2>{page === "홈" ? "최근 출퇴근 기록" : "출퇴근 기록"}</h2>
        {page === "홈" ? (
          <button
            onClick={() => {
              filterBy(null);
              go("기록");
            }}
          >
            전체 보기 <ChevronRight />
          </button>
        ) : (
          <button className="mini" onClick={() => popup({ edit: today })}>
            근태 정정 신청
          </button>
        )}
      </div>
      {page !== "홈" && (
        <div
          className="record-month"
          role="group"
          aria-label="출퇴근 기록 조회 월 선택"
        >
          <button
            type="button"
            aria-label="이전 달"
            onClick={() => filterBy(shiftMonth(month, -1))}
          >
            <ChevronLeft />
          </button>
          <div className="record-month-value">
            <span aria-hidden="true">
              {month.slice(0, 4)}년 {Number(month.slice(5))}월
            </span>
            <input
              aria-label="조회 월"
              type="month"
              value={month}
              onChange={(e) => {
                if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))
                  filterBy(e.target.value);
              }}
            />
          </div>
          <button
            type="button"
            aria-label="다음 달"
            onClick={() => filterBy(shiftMonth(month, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="grid head">
        <span>날짜</span>
        <span>출근</span>
        <span>퇴근</span>
        <span>근무 시간</span>
        <span>상태</span>
        {page !== "홈" && <span>정정</span>}
      </div>
      {!dates.length &&
        (page === "기록" ? (
          <p className="empty">해당 월의 출퇴근 기록이 없습니다.</p>
        ) : (
          empty
        ))}
      {dates.slice(0, page === "홈" ? 5 : undefined).map((d) => {
        const vacation=approvedLeave.filter(x=>x.day===d);
        const i = log(d, "in"),
          o = log(d, "out"),
          q = histories.find((x) => x.day === d && x.state === "pending"),
          m = [i?.mode, o?.mode];
        return (
          <div key={d} className="grid">
            <b>{dateLabel(d)}{vacation.map(x=><small key={x.id} style={{display:"block"}}>{leaveName(x)}</small>)}</b>
            <span>{time(i?.at)}</span>
            <span>{time(o?.at)}</span>
            <span>{period(i?.at, o?.at)}</span>
            <span>
              <em className={q ? "amber" : o ? "green" : ""}>
                {q
                  ? "승인 대기"
                  : o?.mode === "auto_checkout" ? types.auto_checkout
                  : m.includes("fallback")
                    ? "대체 등록"
                    : m.includes("edit")
                      ? "정정"
                      : o
                        ? "정상"
                        : i
                          ? "근무 중"
                          : vacation.length ? "휴가" : "반려"}
              </em>
            </span>
            {page !== "홈" && (
              <button aria-label={d + " 정정"} onClick={() => popup({ edit: d })}>
                <PencilLine />
              </button>
            )}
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
          {!ready && me && <div className="right">{alerts}</div>}
          {ready && (
            <>
              <nav>
                {["홈", "기록", "근무시간", ...(data.leave ? ["휴가"] : []), ...(admin ? ["관리자"] : [])].map(
                  (x) => (
                    <button
                      key={x}
                      className={page === x ? "active" : ""}
                      onClick={() => {
                        if (page !== x) selectAdmin(null);
                        go(x);
                        filterBy(null);
                      }}
                    >
                      {x === "기록" ? "출퇴근" : x}
                    </button>
                  ),
                )}
              </nav>
              <div className="right">
                {alerts}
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
                  ? "출퇴근"
                  : page === "관리자"
                    ? "관리자 설정"
                    : page}
            </h1>
            {page === "홈" && (
              <button
                className="permission-guide"
                onClick={() => popup({ locationError: "guide" })}
              >
                <MapPin />
                위치 권한
              </button>
            )}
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
                <button className="primary" onClick={() => { selectAdmin("설정"); go("관리자"); }}>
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
                  <span>반경 {workRadius(cfg)}m</span>
                </div>
                <button
                  className="primary punch"
                  disabled={!cfg.office || busy || !!b || !!pending || !!missing}
                  onClick={() => run(record)}
                >
                  {b ? <Check /> : kind === "out" ? <LogOut /> : <LogIn />}
                  {missing ? "출근 불가" : b
                    ? "퇴근 완료"
                    : pending
                      ? "승인 대기"
                      : awaitingIn ? "퇴근 신청" : types[kind] + "하기"}
                </button>
                {awaitingIn && (
                  <p>출근 승인 대기 중입니다. 출근이 반려되면 퇴근 신청도 함께 반려됩니다.</p>
                )}
                {missing && <p>{missing.day} 퇴근 기록이 없습니다.</p>}
              </section>
              <section className="card summary">
                <div className="row">
                  <h2>근무 현황</h2>
                  <em className={a ? "green" : "gray"}>
                    ● &nbsp;
                    {pending
                      ? "퇴근 승인 대기"
                      : awaitingIn ? "출근 승인 대기"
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
          {admin && page === "관리자" && (
            <div className="admin-menu" role="group" aria-label="관리자 메뉴">
              {["승인", "직원", ...(data.leave ? ["휴가"] : []), "기록", "설정"].map((tab) => (
                <button key={tab} aria-pressed={panel === tab} onClick={() => selectAdmin(tab)}>
                  {tab}
                  {tab === "승인" && pendingApprovals > 0 && <span>{pendingApprovals}</span>}
                </button>
              ))}
            </div>
          )}
          {page === "근무시간" && <Schedule userId={me.id} key={me.id + me.role} today={today} />}
          {data.leave && (page === "휴가" || (admin && page === "관리자")) && (
            <Leave key={me.id + page} {...{ data, page, today, busy, panel }}
              send={(action, p, title) => run(() => save("leave." + action, p, title))} />
          )}
          {["홈", "기록"].includes(page) && records}
          {page === "관리자" && admin && (
            <>
              {panel === "승인" && (
                <section className="card">
                  <h2>가입 및 근태 승인 · {applicants.length + tasks.length}</h2>
                  {applicants.map((u) => (
                    <div key={u.id} className="item">
                      <span>{u.name} · {u.email}</span>
                      <button className="mini" disabled={busy}
                        onClick={() => run(() => save("approveUser", { id: u.id }, "가입 승인 완료"))}>
                        가입 승인
                      </button>
                    </div>
                  ))}
                  {tasks.map((x) => history(x, true))}
                  {!applicants.length && !tasks.length && <p className="empty">대기 중인 가입·근태 요청이 없습니다.</p>}
                </section>
              )}
              <section className="card" hidden={panel !== "직원"}>
                <h2>직원 관리 · {users.length}</h2>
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
                    {u.role === "pending" || u.id === me.id ? (
                      <small>{roles[u.role] || "가입 대기"}</small>
                    ) : (
                      <select aria-label={u.name + " 권한"} style={{ width: "auto" }}
                        disabled={busy} value={u.role}
                        onChange={(e) => {
                          const role = e.target.value;
                          if (window.confirm(u.name + "님의 권한을 " + roles[role] + "(으)로 변경할까요?"))
                            run(() => save("setRole", { id: u.id, role }, "권한 변경 완료"));
                        }}>
                        {Object.entries(roles).map(([role, label]) => (
                          <option key={role} value={role}>{label}</option>
                        ))}
                      </select>
                    )}
                  </div>
                ))}
              </section>
              <section className="card" hidden={panel !== "설정"}>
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
                        radius: +f.radius,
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
                  <h2>근무지 설정</h2>
                  <p>주소를 검색하거나 지도에서 위치를 지정하고 출퇴근 허용 반경을 설정하세요.</p>
                  <Worksite cfg={cfg} ref={worksiteRef} busy={busy} onCurrent={() => run(fillSite)} />
                  <h2>회사 및 개인정보 설정</h2>
                  <div className="fields">
                    {Object.entries({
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
              <section className="card" hidden={panel !== "기록"}>
                <h2>직원별 출퇴근 기록 · {mock ? "모의" : "실제"}</h2>
                {!logs.some((l) => l.mock === mock) && empty}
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
              <section className="card" hidden={panel !== "기록"}>
                <h2>처리 이력</h2>
                {!requests.some((r) => r.state !== "pending") && empty}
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
        <ScreenBoundary
          dismiss={() => popup("")}
          alternative={
            modal.site || modal.locationError === "guide"
              ? undefined
              : () => popup("fallback")
          }
        >
          <LocationHelp
            issue={modal.locationError}
            meters={modal.meters}
            onClose={() => popup("")}
            onFallback={
              modal.site || modal.locationError === "guide"
                ? undefined
                : () => popup("fallback")
            }
            onRetry={() => {
              popup("");
              run(modal.site ? fillSite : record);
            }}
          />
        </ScreenBoundary>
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
                <section className="account-group">
                  <h3>사용자 권한</h3>
                  <button onClick={() => popup({ locationError: "guide" })}>
                    <MapPin />위치 서비스<ChevronRight />
                  </button>
                  <button onClick={() => popup("gps")}>
                    <ShieldCheck />위치 동의 관리
                    <small>{me.gps ? "동의" : "미동의"}</small><ChevronRight />
                  </button>
                  {!demo && <div ref={setSettingsHost} />}
                </section>
                <section className="account-group">
                  <h3>사용자 약관</h3>
                  <button onClick={() => show(true)}>
                    개인정보 처리방침 및 이용 동의<ChevronRight />
                  </button>
                {data.consents?.slice(0, 1).map((c) => (
                  <small key={c.stamp}>
                    {day(new Date(c.stamp))} {time(c.stamp)} · v{c.version} ·
                    위치 {c.gps ? "동의" : "미동의"}
                  </small>
                ))}
                </section>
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
                  <button className="account-logout" onClick={logout}>
                    <LogOut />로그아웃
                  </button>
                )}
              </>
            )}
            {modal === "gps" && (
              <>
                <h2>개인위치정보 이용 동의</h2>
                <p>
                  출퇴근 버튼을 누를 때만 설정된 반경 {workRadius(cfg)}m 이내인지 기기에서
                  확인합니다. 위치가 불안정하면 약 20초 안에 최대 4회까지
                  측정합니다. 직원 좌표는 저장하거나 전송하지 않습니다. 근무지와
                  시각, 결과는 수집 후 {cfg.days}일 동안 보관합니다. 거부해도
                  대체 등록할 수 있습니다.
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
                {!me.gps && !missing && !pending && !b && (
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
                      <select name="kind" defaultValue={modal.kind || "in"}>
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
                    근무지 반경 {workRadius(cfg)}m 이내임을 확인하지 못했습니다. 서버에 제출한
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
                  {awaitingIn && !modal.edit ? "퇴근 신청" : cfg[modal.edit ? "edit" : "fallback"]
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
          {error || locating || toast || "처리 중…"}
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <ScreenBoundary>
    <App />
  </ScreenBoundary>,
);
