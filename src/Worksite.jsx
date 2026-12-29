import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { MapPin, Search, Navigation } from "lucide-react";
import {
  workRadius,
  MIN_RADIUS,
  MAX_RADIUS,
  validPoint,
} from "./worksite-config.js";

import { createNaverMapsLoader } from "./naver-maps.js";
import { observeMapFrame } from "./map-size.js";

const clientId = import.meta.env.VITE_NAVER_MAP_CLIENT_ID;
const loadMaps = createNaverMapsLoader(clientId);
export default function Worksite({ cfg, busy, onCurrent, ref }) {
  const [point, setPoint] = useState({
    lat: cfg.lat ?? "",
    lng: cfg.lng ?? "",
  });
  const [radius, setRadius] = useState(String(workRadius(cfg)));
  const [address, setAddress] = useState(cfg.address || "");
  const [query, setQuery] = useState(cfg.address || "");
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState("지도를 불러오는 중…");
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [searching, setSearching] = useState(false);
  const [maps, setMaps] = useState(null);
  const element = useRef(null),
    frame = useRef(null),
    objects = useRef(null),
    request = useRef(0),
    mounted = useRef(false);
  const selectedRadius = Number(radius);
  const radiusValid =
    radius.trim() !== "" &&
    Number.isInteger(selectedRadius) &&
    selectedRadius >= MIN_RADIUS &&
    selectedRadius <= MAX_RADIUS;
  const hasPoint = validPoint(point);
  function choosePoint(lat, lng, knownAddress) {
    const token = ++request.current;
    setSearching(false);
    setResults([]);
    setMessage("");
    setPoint({ lat: Number(lat).toFixed(6), lng: Number(lng).toFixed(6) });
    setAddress(knownAddress || "");
    setQuery(knownAddress || "");
    if (knownAddress || !objects.current) return;
    const m = objects.current.maps;
    setMessage("선택한 위치의 주소를 확인하는 중…");
    m.Service.reverseGeocode(
      {
        coords: new m.LatLng(Number(lat), Number(lng)),
        orders: [m.Service.OrderType.ROAD_ADDR, m.Service.OrderType.ADDR].join(
          ",",
        ),
      },
      (code, response) => {
        if (!mounted.current || request.current !== token) return;
        const a = code === m.Service.Status.OK ? response?.v2?.address : null;
        const text = a?.roadAddress || a?.jibunAddress || "";
        setAddress(text);
        setQuery(text);
        setMessage(
          text ? "" : "주소를 찾지 못했지만 선택한 좌표는 저장할 수 있습니다.",
        );
      },
    );
  }
  useImperativeHandle(ref, () => ({ setLocation: choosePoint }));
  useEffect(() => {
    mounted.current = true;
    setLoadFailed(false);
    setStatus("지도를 불러오는 중…");
    const authError = (e) => {
      if (mounted.current) {
        setMaps(null);
        setStatus(e.detail);
        setLoadFailed(true);
      }
    };
    window.addEventListener("inout-map-error", authError);
    loadMaps()
      .then((m) => {
        if (!mounted.current) return;
        setMaps(m);
        setStatus("");
      })
      .catch((error) => {
        if (mounted.current) {
          setStatus(error.message);
          setLoadFailed(true);
        }
      });
    return () => {
      mounted.current = false;
      window.removeEventListener("inout-map-error", authError);
      ++request.current;
    };
  }, [attempt]);
  useEffect(() => {
    if (!maps || !element.current || !frame.current) return;
    const center = new maps.LatLng(
      hasPoint ? Number(point.lat) : 37.5665,
      hasPoint ? Number(point.lng) : 126.978,
    );
    const map = new maps.Map(element.current, {
      center,
      zoom: 15,
      zoomControl: true,
    });
    const marker = new maps.Marker({ position: center, draggable: true });
    const circle = new maps.Circle({
      center,
      radius: workRadius(cfg),
      strokeColor: "#2563eb",
      strokeWeight: 2,
      strokeOpacity: 0.85,
      fillColor: "#2563eb",
      fillOpacity: 0.16,
      clickable: false,
    });
    objects.current = { maps, map, marker, circle };
    const listeners = [
      maps.Event.addListener(map, "click", (e) =>
        choosePoint(e.coord.lat(), e.coord.lng()),
      ),
      maps.Event.addListener(marker, "dragend", () => {
        const p = marker.getPosition();
        choosePoint(p.lat(), p.lng());
      }),
    ];
    const stopResize = observeMapFrame(
      frame.current,
      element.current,
      map,
      maps,
    );
    return () => {
      stopResize();
      objects.current = null;
      // 인증 실패 시 지도 SDK가 먼저 내부 객체를 해제할 수 있다.
      try {
        listeners.forEach((l) => maps.Event.removeListener(l));
        marker.setMap(null);
        circle.setMap(null);
        map.destroy();
      } catch (error) {
        console.warn("지도 정리 중 오류", error);
      }
    };
  }, [maps]);
  useEffect(() => {
    if (!objects.current) return;
    const { map, marker, circle, maps: m } = objects.current;
    if (!hasPoint) {
      marker.setMap(null);
      circle.setMap(null);
      return;
    }
    const center = new m.LatLng(Number(point.lat), Number(point.lng));
    marker.setPosition(center);
    marker.setMap(map);
    circle.setCenter(center);
    circle.setRadius(radiusValid ? selectedRadius : workRadius(cfg));
    circle.setMap(map);
    map.fitBounds(circle.getBounds(), {
      top: 30,
      right: 30,
      bottom: 30,
      left: 30,
    });
  }, [maps, point.lat, point.lng, radius, hasPoint]);
  function editCoordinate(key, value) {
    ++request.current;
    setSearching(false);
    setResults([]);
    setMessage("");
    setAddress("");
    setQuery("");
    setPoint((p) => ({ ...p, [key]: value }));
  }
  function search() {
    if (!maps || !query.trim()) return;
    const token = ++request.current;
    setSearching(true);
    setResults([]);
    setMessage("");
    maps.Service.geocode({ query: query.trim() }, (code, response) => {
      if (!mounted.current || request.current !== token) return;
      setSearching(false);
      if (code !== maps.Service.Status.OK)
        return setMessage("주소 검색에 실패했습니다. 다시 시도해 주세요.");
      const found = (response?.v2?.addresses || []).filter((a) =>
        validPoint({ lat: a.y, lng: a.x }),
      );
      if (!found.length)
        return setMessage(
          "검색 결과가 없습니다. 도로명 또는 지번 주소를 확인해 주세요.",
        );
      setResults(found);
    });
  }
  return (
    <div className="worksite-picker">
      <label>
        근무지명
        <input
          name="office"
          defaultValue={cfg.office || ""}
          required
          maxLength={80}
          placeholder="예: 서울 본사"
        />
      </label>
      <label htmlFor="worksite-search">주소 검색</label>
      <div className="worksite-search">
        <input
          id="worksite-search"
          value={query}
          placeholder="도로명 또는 지번 주소"
          maxLength={200}
          onChange={(e) => {
            ++request.current;
            setQuery(e.target.value);
            setResults([]);
            setSearching(false);
            setMessage("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
        />
        <button
          type="button"
          className="mini"
          disabled={!maps || searching || !query.trim()}
          onClick={search}
        >
          <Search /> 검색
        </button>
      </div>
      {results.length > 0 && (
        <div className="worksite-results" aria-label="주소 검색 결과">
          {results.map((a, i) => (
            <button
              key={i}
              type="button"
              onClick={() =>
                choosePoint(a.y, a.x, a.roadAddress || a.jibunAddress)
              }
            >
              <MapPin />
              <span>
                {a.roadAddress || a.jibunAddress}
                {a.roadAddress && a.jibunAddress && (
                  <small>{a.jibunAddress}</small>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      {status && (
        <div className="worksite-map-placeholder" role="status">
          <MapPin />
          <strong>네이버 지도</strong>
          <small>{status}</small>
          {loadFailed && (
            <button
              type="button"
              className="mini"
              onClick={() => setAttempt((a) => a + 1)}
            >
              지도 다시 불러오기
            </button>
          )}
        </div>
      )}
      {!status && (
        <div className="worksite-map" ref={frame} aria-label="근무지 지도">
          <div className="worksite-map-canvas" ref={element} />
        </div>
      )}
      <small>지도를 클릭하거나 마커를 끌어 근무지 위치를 변경하세요.</small>
      {message && <small role="status">{message}</small>}
      <div className="worksite-selected">
        <MapPin />
        <span>
          <strong>선택된 주소</strong>
          <small>
            {address || (hasPoint ? "좌표 직접 지정" : "아직 선택되지 않음")}
          </small>
        </span>
      </div>
      <input type="hidden" name="address" value={address} />
      <div className="worksite-radius">
        <label htmlFor="worksite-radius">출퇴근 허용 반경 (m)</label>
        <div className="worksite-radius-row">
          <input
            id="worksite-radius"
            name="radius"
            type="number"
            min={MIN_RADIUS}
            max={MAX_RADIUS}
            step="1"
            required
            value={radius}
            onChange={(e) => setRadius(e.target.value)}
          />
          <span>미터</span>
        </div>
        <div className="worksite-presets">
          {[50, 100, 200, 300, 500, 1000].map((v) => (
            <button
              key={v}
              type="button"
              className={Number(radius) === v ? "mini chosen" : "mini"}
              aria-pressed={Number(radius) === v}
              onClick={() => setRadius(String(v))}
            >
              {v}m
            </button>
          ))}
        </div>
        <small>
          마커를 중심으로 파란 원 안에서 출퇴근할 수 있습니다. ({MIN_RADIUS}~
          {MAX_RADIUS.toLocaleString()}m)
        </small>
      </div>
      <button
        type="button"
        className="mini"
        disabled={busy}
        onClick={onCurrent}
      >
        <Navigation /> 현재 위치로 좌표 채우기
      </button>
      <div className="fields">
        <label>
          위도
          <input
            name="lat"
            type="number"
            required
            min="-90"
            max="90"
            step="any"
            value={point.lat}
            onChange={(e) => editCoordinate("lat", e.target.value)}
          />
        </label>
        <label>
          경도
          <input
            name="lng"
            type="number"
            required
            min="-180"
            max="180"
            step="any"
            value={point.lng}
            onChange={(e) => editCoordinate("lng", e.target.value)}
          />
        </label>
      </div>
    </div>
  );
}
