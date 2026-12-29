import { createPortal } from "react-dom";
import React, { useEffect, useRef, useState } from "react";
import { Bell, X, ChevronRight, Settings2 } from "lucide-react";
import { client, day, time } from "./api";
const supported =
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;
async function subscription() {
  if (!supported) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg?.pushManager.getSubscription();
}
async function rpc(op = "list", p = {}) {
  const { data, error } = await client.rpc("inout_alerts", { op, p });
  if (error) throw error;
  return data;
}
export async function disconnect() {
  const sub = await subscription();
  if (!sub) return;
  await Promise.allSettled([
    rpc("unsubscribe", { endpoint: sub.endpoint }),
    sub.unsubscribe(),
  ]);
}
function Schedule({ settings, save, busy }) {
  const [start, setStart] = useState(!!settings?.start);
  const [end, setEnd] = useState(!!settings?.end);
  return (
    <form
      className="schedule"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save({
          start: start ? f.get("start") : null,
          end: end ? f.get("end") : null,
          days: f.getAll("days").map(Number),
        });
      }}
    >
      <h3>출퇴근 10분 전 알림</h3>
      <small>
        한국 시간 기준으로 출퇴근 예정 시각을 입력하세요. 이미 기록했거나 승인
        대기 중이면 알리지 않습니다.
      </small>
      {[
        [start, setStart, "start", "출근", "09:00"],
        [end, setEnd, "end", "퇴근", "18:00"],
      ].map(([enabled, toggle, key, label, defaultTime]) => (
        <div className="row" key={key}>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => toggle(e.target.checked)}
            />
            {label} 알림
          </label>
          <input
            type="time"
            name={key}
            aria-label={label + " 예정 시각"}
            defaultValue={settings?.[key] || defaultTime}
            disabled={!enabled}
            required
          />
        </div>
      ))}
      <fieldset className="week-picker">
        <legend>알림 요일</legend>
        <div className="week">
          {Array.from("월화수목금토일", (d, i) => (
            <label
              key={d}
              className={i === 5 ? "saturday" : i === 6 ? "sunday" : undefined}
            >
              <input
                type="checkbox"
                value={i + 1}
                name="days"
                aria-label={d + "요일"}
                defaultChecked={
                  settings ? settings.days.includes(i + 1) : i < 5
                }
              />
              <span>{d}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button className="primary" disabled={busy}>
        알림 시간 저장
      </button>
    </form>
  );
}
export default function Alerts({ me, navigate, settingsHost }) {
  const [data, set] = useState(null),
    [open, show] = useState(() =>
      new URLSearchParams(location.search).has("alerts"),
    ),
    [settings, edit] = useState(false),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  const dialog = useRef(null),
    seq = useRef(0),
    writing = useRef(false),
    refreshPending = useRef(false);
  const pending = me.role === "pending";
  async function load(op = "list", payload = {}) {
    const write = op !== "list";
    if (!write && writing.current) {
      refreshPending.current = true;
      return;
    }
    if (write) writing.current = true;
    const serial = ++seq.current;
    try {
      const sub = await subscription().catch(() => null);
      const next = await rpc(op, { endpoint: sub?.endpoint, ...payload });
      if (serial === seq.current) set(next);
    } finally {
      if (write) {
        writing.current = false;
        if (refreshPending.current) {
          refreshPending.current = false;
          load().catch(() => say("알림을 불러오지 못했습니다."));
        }
      }
    }
  }
  async function act(fn) {
    if (busy) return;
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(e.message || "알림을 처리할 수 없습니다.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (active && !document.hidden)
        load().catch(() => {
          if (active) say("알림을 불러오지 못했습니다.");
        });
    };
    const receive = (e) => {
      if (e.data === "open-alerts") {
        edit(false);
        show(true);
      }
      refresh();
    };
    if (supported) navigator.serviceWorker.register("/sw.js").catch(() => {});
    refresh();
    const timer = setInterval(refresh, 30000);
    navigator.serviceWorker?.addEventListener("message", receive);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      navigator.serviceWorker?.removeEventListener("message", receive);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current;
    el.showModal();
    load().catch(() => say("알림을 불러오지 못했습니다."));
    return () => el.close();
  }, [open]);
  async function toggle() {
    if (data.subscribed) {
      await disconnect();
      await load();
      return say("이 기기에서 알림을 껐습니다.");
    }
    if ((await Notification.requestPermission()) !== "granted")
      throw Error("브라우저의 사이트 설정에서 알림을 허용해 주세요.");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: data.key,
      }));
    await load("subscribe", sub.toJSON());
    say("기기 알림을 켰습니다.");
  }
  const count = data?.count || 0;
  return (
    <>
      <button
        className="alert-bell"
        aria-label={"알림 " + count + "건"}
        onClick={() => {
          edit(false);
          show(true);
          say("");
        }}
      >
        <Bell />
        {count > 0 && <span>{count > 99 ? "99+" : count}</span>}
      </button>
      {settingsHost && createPortal(
        <button onClick={() => {
          edit(true);
          say("");
          show(true);
        }}>
          <Settings2 />알림 설정<ChevronRight />
        </button>,
        settingsHost,
      )}
      {open && (
        <dialog
          ref={dialog}
          className="alert-box"
          onCancel={() => show(false)}
          aria-label={settings ? "알림 설정" : "알림"}
        >
          <div className="row">
            <h2>{settings ? "알림 설정" : "알림"}</h2>
            <button
              onClick={() => {
                show(false);
                if (location.search.includes("alerts"))
                  history.replaceState(null, "", "/");
              }}
              aria-label="닫기"
            >
              <X />
            </button>
          </div>
          <div className="row">
            {!settings && count > 0 && (
              <button
                disabled={busy}
                onClick={() => act(() => load("read", { id: "all" }))}
              >
                모두 읽음
              </button>
            )}
          </div>
          {message && <p role="status">{message}</p>}
          {!data && !message && <small>불러오는 중…</small>}
          {settings && data && (
            <>
              <h3>이 기기의 푸시 알림</h3>
              {supported ? (
                <>
                  <small>
                    가입과 근태 신청, 승인 결과 및 설정한 출퇴근 알림을
                    받아보세요. 허용 시 기기 구독 주소와 키를 저장합니다.
                  </small>
                  <button
                    className="mini"
                    disabled={!data.key || busy}
                    onClick={() => act(toggle)}
                  >
                    {data.subscribed ? "기기 알림 끄기" : "기기 알림 켜기"}
                  </button>
                </>
              ) : (
                <p>
                  iPhone은 Safari 공유 메뉴에서 홈 화면에 추가한 뒤 앱을 열어
                  주세요. 푸시를 지원하지 않는 브라우저에서는 알림 목록을
                  이용하세요.
                </p>
              )}
              {!pending && (
                <Schedule
                  settings={data.settings}
                  busy={busy}
                  save={(p) =>
                    act(async () => {
                      await load("schedule", p);
                      say("알림 시간을 저장했습니다.");
                    })
                  }
                />
              )}
            </>
          )}
          {!settings && data && (
            <>
              {!data.subscribed && (
                <button className="mini" onClick={() => edit(true)}>
                  기기 알림과 출퇴근 시간 설정
                </button>
              )}
              {!data.items.length && (
                <p className="empty">아직 받은 알림이 없습니다.</p>
              )}
              {data.items.map((x) => (
                <button
                  key={x.id}
                  className={"alert-item " + (x.seen ? "" : "unseen")}
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await load("read", { id: x.id });
                      show(false);
                      navigate(x.destination);
                    })
                  }
                >
                  <span>
                    {x.body}
                    <small>
                      {day(new Date(x.created))} · {time(x.created)}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
              <small>최근 30일 동안의 알림을 최대 50건 표시합니다.</small>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
