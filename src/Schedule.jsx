import React, { useState, useEffect } from "react";
import { api } from "./api";
import "./schedule.css";
import { shiftHours } from "./shiftHours";
import { leaveName } from "./Leave";

function shift(day, n) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
const monday = (day) => shift(day, -((new Date(day).getUTCDay() + 6) % 7));
const pastScheduleMessage = "지난 일정은 수정할 수 없습니다.";
const weekdays = "월화수목금";

function Shift({ person, date }) {
  const units = person.leave?.[date];
  const parts = person.leaveSlots?.[date] || [];
  const hours = person.days[date] || person.base;
  const labels =
    units === 4
      ? ["휴가"]
      : parts.length
        ? parts.map(leaveName)
        : units
          ? ["부분 휴가"]
          : [];
  return (
    <span className="shift">
      {labels.map((label) => (
        <span key={label} className="vacation">
          {label}
        </span>
      ))}
      {units !== 4 &&
        shiftHours(hours, parts, person.dailyLunch?.[date] ?? person.lunch).map(
          (range) => (
            <span key={range} className={person.days[date] ? "special" : ""}>
              {range}
            </span>
          ),
        )}
    </span>
  );
}

export default function Schedule({ today }) {
  const [week, setWeek] = useState(monday(today));
  const [scope, select] = useState("week");
  const [team, setTeam] = useState([]);
  const [busy, wait] = useState(false);
  const [message, notify] = useState("");
  const days = Array.from({ length: 5 }, (_, i) => shift(week, i));
  useEffect(() => {
    let current = true;
    setTeam([]);
    notify("");
    select("week");
    edit({});
    api("schedule.read", { day: week })
      .then((rows) => {
        if (current) setTeam(rows);
      })
      .catch((e) => {
        if (current) notify(e.message);
      });
    return () => {
      current = false;
    };
  }, [week]);
  const me = team[0];
  const targetDay = scope === "week" ? week : scope;
  const locked = targetDay < today;
  const override = me?.days[scope];
  const hours = override || me?.base;
  const [draft, edit] = useState({});
  const [baseStart, baseEnd] = hours?.split("–") || ["09:00", "18:00"];
  const start = draft.start ?? baseStart;
  const end = draft.end ?? baseEnd;
  const lunch = draft.lunch ?? me?.dailyLunch?.[scope] ?? me?.lunch ?? true;
  const preview =
    start && end && start < end
      ? shiftHours(start + "–" + end, me?.leaveSlots?.[scope], lunch).join(
          ", ",
        ) || "휴가"
      : "시간을 확인하세요";
  async function change(op, values = {}) {
    if (locked) return window.alert(pastScheduleMessage);
    wait(true);
    notify("");
    try {
      setTeam(
        await api("schedule." + op, {
          ...values,
          day: targetDay,
        }),
      );
      edit({});
      notify(
        op === "reset"
          ? "주간 기본 시간으로 복원했습니다."
          : "근무시간을 저장했습니다.",
      );
    } catch (e) {
      if (e.message === pastScheduleMessage) window.alert(pastScheduleMessage);
      else notify(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="schedule">
      <section className="card">
        <div className="weekbar">
          <button disabled={busy} onClick={() => setWeek(shift(week, -7))}>
            ‹ 이전 주
          </button>
          <strong>
            {week.replaceAll("-", ".")} ~{" "}
            {days.at(-1).slice(5).replace("-", ".")}
          </strong>
          <button disabled={busy} onClick={() => setWeek(shift(week, 7))}>
            다음 주 ›
          </button>
        </div>
        {me ? (
          <>
            <form
              aria-label="근무시간 설정"
              key={scope + hours}
              onSubmit={(e) => {
                e.preventDefault();
                change(scope === "week" ? "week" : "day", {
                  start,
                  end,
                  lunch,
                });
              }}
            >
              <label>
                적용 범위
                <select
                  disabled={busy}
                  value={scope}
                  onChange={(e) => {
                    edit({});
                    select(e.target.value);
                    notify("");
                  }}
                >
                  <option value="week">
                    주간 기본 · {shiftHours(me.base, [], me.lunch)[0]}
                  </option>
                  {days.map((d, i) => (
                    <option key={d} value={d}>
                      {d.slice(5)} ({weekdays[i]})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                시작
                <input
                  required
                  disabled={busy || locked}
                  type="time"
                  name="start"
                  value={start}
                  onChange={(e) => edit({ ...draft, start: e.target.value })}
                />
              </label>
              <label>
                기준 종료
                <input
                  required
                  disabled={busy || locked}
                  type="time"
                  name="end"
                  value={end}
                  onChange={(e) => edit({ ...draft, end: e.target.value })}
                />
              </label>
              <div className="lunch-row">
                <label>
                  <input
                    type="checkbox"
                    name="lunch"
                    checked={lunch}
                    disabled={busy || locked}
                    onChange={(e) =>
                      edit({ ...draft, lunch: e.target.checked })
                    }
                  />
                  점심시간 사용
                </label>
                <output>근무 예정 {preview}</output>
                <small>
                  점심시간을 사용하지 않으면 기준 종료가 1시간 앞당겨집니다.
                  4시간 이하 일정은 그대로 유지됩니다.
                </small>
              </div>
              <button className="primary" disabled={busy}>
                저장
              </button>
            </form>
            {locked && (
              <p>
                {scope === "week" && days.at(-1) >= today
                  ? "월요일이 지나 주간 기본 시간은 변경할 수 없습니다. 적용 범위에서 오늘 또는 이후 날짜를 선택하세요."
                  : "지난 일정은 조회만 가능합니다."}
              </p>
            )}
            {override && (
              <button disabled={busy} onClick={() => change("reset")}>
                하루 변경 취소
              </button>
            )}
          </>
        ) : (
          !message && <p>불러오는 중…</p>
        )}
        <div role="status">{message}</div>
      </section>
      {me && (
        <section className="card">
          <h2>직원 근무 일정</h2>
          <p>한국 시간 기준 · 파란색은 하루만 변경한 시간입니다.</p>
          <div className="daily-list">
            {days.map((d, i) => (
              <section key={d}>
                <h3>
                  <time dateTime={d}>
                    {Number(d.slice(5, 7))}월 {Number(d.slice(8))}일 (
                    {weekdays[i]})
                  </time>
                  {d === today && <span>오늘</span>}
                </h3>
                <ul>
                  {team.map((t) => (
                    <li key={t.id}>
                      <span>
                        {t.name}
                        {t === me ? " (나)" : ""}
                      </span>
                      <Shift person={t} date={d} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="weekgrid">
            <table>
              <thead>
                <tr>
                  <th>직원</th>
                  {days.map((d, i) => (
                    <th key={d}>
                      {weekdays[i]} {d.slice(5).replace("-", "/")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {team.map((t) => (
                  <tr key={t.id}>
                    <th>
                      {t.name}
                      {t === me ? " (나)" : ""}
                    </th>
                    {days.map((d) => (
                      <td key={d}>
                        <Shift person={t} date={d} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
