import LocationHelp from "./LocationHelp";
import React, { useState } from "react";
import {
  LocateFixed,
  MapPin,
  LogIn,
  LogOut,
  RotateCcw,
  Check,
  ShieldCheck,
} from "lucide-react";
import { locate, distance, time } from "./api";

export default function Trial({ Logo, Clock }) {
  const [issue, setIssue] = useState(null);
  const [office, setOffice] = useState(null);
  const [entries, record] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, say] = useState("");
  const [consent, agree] = useState(false);
  const stage = office ? 1 + entries.length : 0;
  const Icon = [LocateFixed, LogIn, LogOut, Check][stage];
  function reset() {
    setOffice(null);
    record([]);
    say("");
    agree(false);
  }
  async function check() {
    if (!consent || busy || stage === 3) return;
    setIssue(null);
    setBusy(true);
    say("");
    try {
      const point = await locate();
      const accuracy = Math.ceil(point.accuracy);
      if (!Number.isFinite(accuracy) || accuracy > 200) {
        say(
          "위치 오차가 너무 큽니다. 정확한 위치를 켜고 창가나 야외에서 다시 시도해 주세요.",
        );
        return;
      }
      if (!office) {
        setOffice({ lat: point.latitude, lng: point.longitude });
        say("현재 위치를 임시 근무지로 설정했습니다. 이제 출근을 눌러 주세요.");
      } else {
        const meters = distance(point, office);
        if (meters > 200) {
          say(
            "근무지에서 약 " +
              Math.ceil(meters) +
              "m 떨어져 있습니다. 반경 200m 안에서 다시 시도해 주세요.",
          );
          return;
        }
        record([
          ...entries,
          { at: new Date(), meters: Math.round(meters), accuracy },
        ]);
        say(
          stage === 1
            ? "출근을 기록했습니다. 퇴근할 때 위치를 다시 확인합니다."
            : "퇴근을 기록했습니다. 테스트를 마쳤습니다.",
        );
      }
    } catch (error) {
      setIssue(error?.code || 2);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <div className="bar">
          <Logo />
          <a className="right mini" href="/?cloud">
            직원 로그인
          </a>
        </div>
      </header>
      <main className="trial">
        <div className="row heading">
          <h1>GPS 출퇴근 테스트</h1>
          <em>기기 전용</em>
        </div>
        <div className="top">
          <section className="hero">
            <div className="date">
              <MapPin />
              {office ? "임시 근무지 · 반경 200m" : "현재 위치를 기준으로 시작"}
            </div>
            <div className="clock">
              <Clock />
            </div>
            <div className="place">
              한국 시간 ·{" "}
              {["설정 전", "출근 전", "근무 중", "퇴근 완료"][stage]}
            </div>
          </section>
          <section className="card summary">
            <h2>내 테스트 기록</h2>
            {["출근", "퇴근"].map((label, i) => (
              <div key={label}>
                <div className={"stat s" + i}>
                  <i>{i ? <LogOut /> : <LogIn />}</i>
                  {label}
                  <strong>{time(entries[i]?.at, true)}</strong>
                </div>
                {entries[i] && (
                  <small>
                    거리 {entries[i].meters}m · 위치 정확도 ±
                    {entries[i].accuracy}m
                  </small>
                )}
              </div>
            ))}
          </section>
        </div>
        <section className="card controls">
          {!office && (
            <label>
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(e) => agree(e.target.checked)}
              />
              테스트를 위한 위치 이용에 동의합니다.
            </label>
          )}
          <p>
            버튼을 누를 때마다 위치를 한 번 확인합니다. 임시 근무지와 기록은 이
            화면에서만 사용하며 서버에 보내지 않습니다. 새로고침하면 모두
            사라집니다.
          </p>
          {stage !== 3 && (
            <button
              className="primary"
              disabled={busy || !consent}
              onClick={check}
            >
              <Icon />
              {busy
                ? "위치 확인 중…"
                : ["현재 위치를 근무지로 설정", "출근하기", "퇴근하기"][stage]}
            </button>
          )}
          <b role="status">{message}</b>
          {(office || message) && (
            <button disabled={busy} onClick={reset}>
              <RotateCcw />
              테스트 초기화
            </button>
          )}
          <small>
            <ShieldCheck /> 동의하지 않으면 이 테스트를 사용할 수 없습니다. 동의
            철회는 초기화를 누르고 브라우저에서 위치 권한을 해제하세요.
          </small>
        </section>
      </main>
      {issue && (
        <LocationHelp
          issue={issue}
          onClose={() => setIssue(null)}
          onRetry={check}
        />
      )}
    </>
  );
}
