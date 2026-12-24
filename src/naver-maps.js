// Wait for NAVER's documented async callback and for the geocoder submodule.
// A script load event alone does not mean the SDK is initialized.
export function createNaverMapsLoader(clientId, win = window, doc = document) {
  let pending;
  let ready;
  let authError;
  return function loadMaps() {
    if (authError) return Promise.reject(authError);
    if (ready) return Promise.resolve(ready);
    if (pending) return pending;
    if (!clientId)
      return Promise.reject(
        new Error("네이버 지도 Client ID가 설정되지 않았습니다."),
      );
    pending = new Promise((resolve, reject) => {
      const script = doc.createElement("script");
      let settled = false;
      let poll;
      const finish = (value, error) => {
        if (settled) return;
        settled = true;
        clearInterval(poll);
        clearTimeout(deadline);
        if (error) {
          script.remove();
          reject(error);
        } else {
          ready = value;
          resolve(value);
        }
      };
      const fail = (message) => finish(null, new Error(message));
      const check = () => {
        const maps = win.naver?.maps;
        if (
          typeof maps?.Map === "function" &&
          typeof maps?.Marker === "function" &&
          typeof maps?.Circle === "function" &&
          typeof maps?.Service?.geocode === "function" &&
          typeof maps?.Service?.reverseGeocode === "function"
        )
          finish(maps);
      };
      const deadline = setTimeout(() => {
        const maps = win.naver?.maps;
        fail(
          typeof maps?.Map === "function"
            ? "주소 검색 모듈이 준비되지 않았습니다. 네이버 클라우드의 Geocoding 및 Reverse Geocoding 설정을 확인해 주세요."
            : "네이버 지도 초기화 시간이 초과되었습니다. 다시 시도해 주세요.",
        );
      }, 25000);
      win.navermap_authFailure = () => {
        const message =
          "네이버 지도 인증에 실패했습니다. Client ID 및 Web 서비스 URL, Dynamic Map 설정을 확인해 주세요.";
        authError = new Error(message);
        ready = null;
        finish(null, authError);
        win.dispatchEvent(
          new CustomEvent("inout-map-error", { detail: message }),
        );
      };
      // Register before appending the script; the callback may run before onload.
      win.inoutNaverMapsReady = check;
      script.src =
        "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=" +
        encodeURIComponent(clientId) +
        "&submodules=geocoder&callback=inoutNaverMapsReady";
      script.async = true;
      script.onload = check;
      script.onerror = () =>
        fail(
          "네이버 지도 연결에 실패했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.",
        );
      poll = setInterval(check, 100);
      doc.head.append(script);
    }).catch((error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}
