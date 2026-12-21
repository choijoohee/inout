import React, { useEffect, useRef, useState } from "react";
import { MapPinOff, RefreshCw, X } from "lucide-react";

const guides = {
  "iPhone·iPad": [
    "설정 → 개인정보 보호 및 보안 → 위치 서비스에서 위치 서비스를 켜세요.",
    "Safari 웹 사이트 또는 사용 중인 브라우저를 선택하고 앱을 사용하는 동안 위치를 허용하세요.",
    "사이트 권한을 차단했다면 브라우저의 웹사이트 설정에서 위치를 허용하세요.",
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
const reasons = {
  1: "위치 접근이 차단됐습니다. 기기의 위치 서비스와 사이트 권한을 확인해 주세요.",
  2: "현재 위치를 찾을 수 없습니다. 위치 서비스가 켜져 있다면 창가나 야외에서 다시 시도해 주세요.",
  3: "위치 확인 시간이 초과됐습니다. 신호가 잘 잡히는 곳에서 다시 시도해 주세요.",
  unsupported:
    "이 브라우저에서는 위치를 사용할 수 없습니다. Safari나 Chrome에서 링크를 직접 열어 주세요.",
};
export default function LocationHelp({ issue, onClose, onRetry, onFallback }) {
  const ref = useRef(null);
  const [device, setDevice] = useState(platform);
  useEffect(() => {
    const dlg = ref.current;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="location-help"
      aria-labelledby="location-title"
      aria-describedby="location-reason"
      onCancel={onClose}
    >
      <div className="row">
        <i>
          <MapPinOff />
        </i>
        <button aria-label="닫기" onClick={onClose}>
          <X />
        </button>
      </div>
      <h2 id="location-title">위치 설정을 확인해 주세요</h2>
      <p id="location-reason">{reasons[issue] || reasons[2]}</p>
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
        {guides[device].map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>설정을 변경한 뒤 이 화면으로 돌아와 다시 시도하세요.</p>
      <button className="primary" onClick={onRetry}>
        <RefreshCw />
        위치 다시 확인
      </button>
      {onFallback && (
        <button className="alternative" onClick={onFallback}>
          위치 인증 없이 대체 등록
        </button>
      )}
    </dialog>
  );
}
