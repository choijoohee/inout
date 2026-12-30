import React, { useState } from "react";
const kinds = { 4: "연차", 2: "반차", 1: "반반차" };
// 과거 신청 표시를 위해 기존 구간 번호를 유지한다.
const slots = {
  4: ["종일"],
  2: ["오전", "오후"],
  1: ["오전 전반", "오전 후반", "오후 전반", "오후 후반"],
};
const labels = {
  pending: "승인 대기",
  approved: "승인",
  cancel: "취소 대기",
  withdrawn: "철회",
  cancelled: "취소 완료",
  rejected: "반려",
};
export const leaveName = (x) =>
  kinds[x.units] + " · " + slots[x.units][x.slot / x.units];
export const needsLeaveApproval = (x) => ["pending", "cancel"].includes(x.state);
export const confirmed = (x) => ["approved", "cancel"].includes(x.state);
function balance(leave, id) {
  const total = leave.grants[id] || 0;
  const mine = leave.items.filter((x) => x.owner === id);
  const sum = (f) => mine.filter(f).reduce((a, x) => a + x.units, 0);
  const used = sum(confirmed),
    pending = sum((x) => x.state === "pending");
  return { total, left: total - used - pending, used, pending };
}
function Settings({ leave, send, users, busy }) {
  const [enabled, set] = useState(leave.enabled);
  const [owner, pick] = useState(
    users.find((x) => x.role === "member")?.id || users[0].id,
  );
  const { total, left } = balance(leave, owner);
  return (
    <>
      <h2>휴가 설정</h2>
      <p>
        직원이 신청할 수 있는 유형을 선택하세요. 모두 끄면 신규 신청만
        중지됩니다.
      </p>
      <div className="leave-options">
        {[4, 2, 1].map((n) => (
          <label key={n}>
            <input
              type="checkbox"
              checked={enabled.includes(n)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...enabled, n]
                    : enabled.filter((x) => x !== n),
                )
              }
            />
            {kinds[n]} · {n / 4}일
          </label>
        ))}
      </div>
      <button
        className="primary"
        disabled={busy}
        onClick={() =>
          send("settings", { enabled }, "휴가 유형을 저장했습니다.")
        }
      >
        휴가 유형 저장
      </button>
      <h3>직원별 휴가 부여</h3>
      <select
        aria-label="휴가 대상 직원"
        value={owner}
        onChange={(e) => pick(e.target.value)}
      >
        {users
          .filter((x) => x.role !== "pending")
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} ({x.email})
            </option>
          ))}
      </select>
      <p>
        신청 가능 {left / 4}일 · 승인 및 대기분을 포함한 누적 총량을 입력하세요.
      </p>
      <form
        key={owner + ":" + total}
        onSubmit={(e) => {
          e.preventDefault();
          send(
            "grant",
            {
              owner,
              units: Number(e.currentTarget.elements.amount.value) * 4,
              previous: total,
            },
            "총 부여량을 저장했습니다.",
          );
        }}
      >
        <label>
          총 부여량(일)
          <input
            name="amount"
            type="number"
            required
            min={(total - left) / 4}
            max="10000"
            step="0.25"
            defaultValue={total / 4}
          />
        </label>
        <button disabled={busy} className="primary">
          부여량 저장
        </button>
      </form>
    </>
  );
}
export default function Leave({ data, page, today, send, busy, panel }) {
  const { leave, me, users } = data;
  const [date, pick] = useState(today);
  const [choice, select] = useState(0);
  const [slot, choose] = useState(0);
  const options = [4, 2, 1].filter((n) => leave.enabled.includes(n));
  const units = options.includes(choice) ? choice : options[0];
  const start = units === choice ? slot : 0;
  const { total, left, used, pending } = balance(leave, me.id);
  const manage = page === "관리자";
  const items = leave.items.filter((x) =>
    manage ? needsLeaveApproval(x) : x.owner === me.id,
  );
  const overlaps = (s) =>
    items.some(
      (x) =>
        x.day === date &&
        (confirmed(x) || x.state === "pending") &&
        x.slot < s + units &&
        x.slot + x.units > s,
    );
  const issue = !date ? ""
    : date < today ? "오늘 또는 이후의 날짜를 선택해 주세요."
    : overlaps(start) ? "이미 신청한 구간과 겹칩니다."
    : left < units ? "휴가 잔액이 부족합니다." : "";
  return (
    <section className="card leave" hidden={manage && !["승인", "휴가"].includes(panel)}>
      {manage ? (
        <div hidden={panel !== "휴가"}>
          <Settings
            key={leave.enabled.join()}
            {...{ leave, send, users, busy }}
          />
        </div>
      ) : (
        <>
          <div className="leave-balance">
            <h2>내 휴가 · 신청 가능 <strong>{left / 4}일</strong></h2>
            <div>
              <span>총 부여 <b>{total / 4}일</b></span>
              <span>승인 <b>{used / 4}일</b></span>
              <span>승인 대기 <b>{pending / 4}일</b></span>
            </div>
          </div>
          {!units ? (
            <p>현재 신청 가능한 휴가 유형이 없습니다.</p>
          ) : (
            <div className="leave-form">
              <h3>휴가 신청</h3>
              <label>
                휴가일
                <input
                  type="date"
                  min={today}
                  value={date}
                  onChange={(e) => pick(e.target.value)}
                />
              </label>
              <div className="leave-options" role="group" aria-label="휴가 유형">
                <b>휴가 유형</b>
                {options.map((n) => (
                  <button
                    key={n}
                    aria-pressed={n === units}
                    onClick={() => {
                      select(n);
                      choose(0);
                    }}
                  >
                    {kinds[n]} <small>{n / 4}일</small>
                  </button>
                ))}
              </div>
              {units < 4 && (
                <div className="leave-options" role="group" aria-label="시간대">
                  <b>시간대</b>
                  {(units === 1 ? [0, 3] : [0, 2]).map((offset) => (
                    <button
                      key={offset}
                      aria-pressed={start === offset}
                      onClick={() => {
                        select(units);
                        choose(offset);
                      }}
                    >
                      {slots[units][offset / units]}
                    </button>
                  ))}
                </div>
              )}
              <p role="status" className={issue ? "issue" : ""}>
                {!date ? "휴가일을 선택해 주세요." : issue || <>신청 후 잔여 <b>{(left - units) / 4}일</b></>}
              </p>
              <button
                className="primary"
                disabled={busy || !date || !!issue}
                onClick={async () => {
                  const saved = await send(
                    "apply",
                    { day: date, units, slot: start },
                    "휴가 신청이 정상적으로 접수되었습니다.",
                  );
                  if (saved) {
                    pick("");
                    select(0);
                    choose(0);
                  }
                }}
              >
                {kinds[units]} 신청
              </button>
            </div>
          )}
        </>
      )}
      {(!manage || panel === "승인") && (
        <>
          <h3>
            {manage ? "휴가 승인 대기" : "내 휴가 신청 내역"} · {items.length}
          </h3>
          {!items.length && <p className="empty">{manage ? "대기 중인 휴가 요청이 없습니다." : "휴가 신청 내역이 없습니다."}</p>}
          {items.map((x) => {
            const change = (op, reason) =>
              send(
                "change",
                { id: x.id, op, reason },
                "휴가 내역을 변경했습니다.",
              );
            return (
              <article key={x.id}>
                <b>
                  {manage && users.find((y) => y.id === x.owner)?.name + " "}
                  {x.day} · {leaveName(x)}
                </b>
                <p>
                  <em className={needsLeaveApproval(x) ? "amber" : x.state === "approved" ? "green" : ""}>{labels[x.state]}</em>
                  {x.reason && " · 반려 사유 " + x.reason}
                </p>
                {manage ? (
                  <div className="leave-options">
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          me.id !== x.owner ||
                          confirm("본인의 신청을 승인하시겠습니까?")
                        )
                          change("accept");
                      }}
                    >
                      {x.state === "cancel" ? "취소 승인" : "승인"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        let reason = prompt("반려 사유를 입력하세요.");
                        while (reason !== null && !reason.trim()) {
                          alert("반려 사유를 입력해야 합니다.");
                          reason = prompt("반려 사유를 입력하세요.");
                        }
                        if (reason !== null) change("reject", reason.trim());
                      }}
                    >
                      반려
                    </button>
                  </div>
                ) : x.state === "pending" ? (
                  <button disabled={busy} onClick={() => change("withdraw")}>
                    신청 철회
                  </button>
                ) : x.state === "approved" && x.day >= today ? (
                  <button disabled={busy} onClick={() => change("cancel")}>
                    취소 요청
                  </button>
                ) : null}
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
