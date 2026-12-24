import React, { useEffect, useRef, useState } from "react";
import { MapPinOff, MapPin, RefreshCw, X } from "lucide-react";

const guides = {
  "iPhone·iPad": [
    "설정 → 개인정보 보호 및 보안 → 위치 서비스에서 ‘Safari 웹 사이트’를 여세요. ‘inout’이 보이면 그 항목도 확인하세요.",
    "‘앱을 사용하는 동안’을 선택하고 ‘정확한 위치’를 켜세요.",
    "Safari에서 이 사이트를 열고 주소창 왼쪽 페이지 메뉴 → 더 보기(…) → 이 웹사이트 설정 → 위치를 ‘허용’으로 바꾸세요.",
  ],
  Android: [
    "설정 → 위치에서 ‘위치 사용’을 켜세요.",
    "설정 → 앱 → 사용 중인 브라우저 → 권한 → 위치에서 앱 사용 중 허용을 선택하세요.",
    "Chrome에서는 설정 → 사이트 설정 → 위치에서 이 사이트의 차단을 해제하세요.",
  ],
  PC: [
    "컴퓨터의 개인정보 보호 설정에서 위치 서비스와 브라우저의 위치 접근을 켜세요.",
    "주소창 옆 사이트 설정에서 위치 권한을 허용하세요.",
  ],
};
function platform() {
  if (/Android/i.test(navigator.userAgent)) return "Android";
  if (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
    return "iPhone·iPad";
  return "PC";
}
const titles = {
  guide: "위치 권한 설정 안내",
  1: "위치 접근이 차단됐습니다",
  2: "현재 위치를 찾을 수 없습니다",
  3: "위치 확인 시간이 초과됐습니다",
  accuracy: "위치 오차가 200m를 넘습니다",
  hidden: "앱을 다시 열어 주세요",
  unsupported: "이 화면에서 위치를 사용할 수 없습니다",
};
const reasons = {
  guide: "출퇴근 인증을 위해 위치 접근 권한이 필요합니다.",
  1: "기기의 위치 서비스가 켜져 있어도 앱이나 웹사이트의 위치 권한이 차단되어 있을 수 있습니다.",
  2: "기기에서 위치를 받지 못했습니다. 창가나 실외에서 다시 시도해 주세요.",
  3: "화면을 켜 둔 상태에서 창가나 실외로 이동해 다시 시도해 주세요.",
  hidden: "위치를 확인하는 동안 이 화면을 열어 두세요.",
  unsupported:
    "이 브라우저에서는 위치를 사용할 수 없습니다. Safari나 Chrome에서 링크를 직접 열어 주세요.",
};
export default function LocationHelp({
  issue,
  meters,
  onClose,
  onRetry,
  onFallback,
}) {
  const ref = useRef(null);
  const [copied, copy] = useState(false);
  const installed =
    navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  const url = location.origin + "/location.html";
  const [device, setDevice] = useState(platform);
  const instructions =
    issue === "accuracy"
      ? [
          "정확한 위치를 켜고 창가나 실외에서 다시 시도해 주세요.",
          ...guides[device].slice(0, 2),
        ]
      : guides[device];
  const guideOnly = issue === "guide";
  const [checking, check] = useState(false);
  const [result, setResult] = useState("");
  function testAccess() {
    if (checking) return;
    check(true);
    setResult("현재 위치를 확인하고 있습니다…");
    const finish = (text) => {
      check(false);
      setResult(text);
    };
    const fail = (e) => finish(titles[e?.code] || titles.unsupported);
    try {
      if (!navigator.geolocation) return finish(titles.unsupported);
      navigator.geolocation.getCurrentPosition(
        ({ coords }) =>
          finish(
            Number.isFinite(coords.accuracy) && coords.accuracy <= 200
              ? "위치 접근 성공 · 출퇴근 기록은 남지 않았습니다."
              : "위치 접근 성공 · 오차가 큽니다. 정확한 위치를 켜고 다시 확인하세요.",
          ),
        fail,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
      );
    } catch (e) {
      fail(e);
    }
  }
  useEffect(() => {
    const dlg = ref.current;
    if (typeof dlg.showModal === "function") {
      dlg.showModal();
      return () => dlg.close();
    }
    dlg.setAttribute("open", "");
  }, []);
  return (
    <dialog
      ref={ref}
      className={`location-help${guideOnly ? " location-guide" : ""}`}
      aria-labelledby="location-title"
      aria-describedby="location-reason"
      onCancel={onClose}
    >
      <div className="row location-help-header">
        <i>{guideOnly ? <MapPin /> : <MapPinOff />}</i>
        <button aria-label="닫기" onClick={onClose}>
          <X />
        </button>
      </div>
      <h2 id="location-title">{titles[issue] || titles[2]}</h2>
      <p id="location-reason">
        {issue === "accuracy"
          ? "위치가 확인됐지만 측정 오차가 약 ±" +
            meters +
            "m입니다. 근무지까지의 거리가 아닙니다."
          : reasons[issue] || reasons[2]}
      </p>
      {issue !== "hidden" && issue !== "unsupported" && (
        <>
          {!guideOnly && <h3 className="howto">위치 권한 확인 방법</h3>}
          {guideOnly ? (
            <div className="location-guide-steps">
              {Object.entries(guides).map(([key, steps]) => (
                <section key={key}>
                  <h3>{key}</h3>
                  <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
                </section>
              ))}
            </div>
          ) : (<>
          <div className="devices">
            {Object.keys(guides).map((key) => (
              <button
                key={key}
                aria-pressed={key === device}
                onClick={() => setDevice(key)}
              >
                {key}
              </button>
            ))}
          </div>
          <ol>
            {instructions.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          </>)}
        </>
      )}
      {guideOnly && <p className="location-guide-note">정확한 위치 사용도 활성화해 주세요.</p>}
      {issue !== "unsupported" && issue !== "hidden" && (
        <div className="permission-test">
          <button className="mini" disabled={checking} onClick={testAccess}>
            <MapPin />
            위치 권한만 확인
          </button>
          <small role="status">
            {result ||
              "현재 위치를 한 번 확인합니다. 좌표를 저장하거나 전송하지 않으며 출퇴근도 기록하지 않습니다."}
          </small>
        </div>
      )}
      {installed && device === "iPhone·iPad" && (
        <div className="safari-help">
          <p>
            아래 주소를 Safari 주소창에 붙여 넣으면 로그인이나 출근 기록 없이
            위치 권한만 확인할 수 있습니다.
          </p>
          <button
            className="mini"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                copy(true);
              } catch {
                copy("manual");
              }
            }}
          >
            {copied === true ? "주소 복사 완료" : "Safari용 주소 복사"}
          </button>
          {copied === "manual" && (
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          )}
        </div>
      )}
      {guideOnly ? (
        <button className="primary" onClick={onClose}>
          확인
        </button>
      ) : (
        <button className="primary" disabled={checking} onClick={onRetry}>
          <RefreshCw />
          {onFallback ? "출퇴근 인증 재시도" : "위치 다시 확인"}
        </button>
      )}
      {onFallback && (
        <button className="alternative" onClick={onFallback}>
          위치 인증 없이 대체 등록
        </button>
      )}
    </dialog>
  );
}
