"""카카오 로컬 API를 이용한 주변 장소 검색과 도보 시간 추정.

API 키는 환경변수를 우선하며, 없으면 이 파일 옆의 .env에서 읽는다.
사용자 위치는 프론트엔드에서 권한을 받아 위도와 경도로 전달해야 한다.
"""

import math
import os
import shlex
from collections.abc import Callable
from pathlib import Path
from typing import Any

import requests


CATEGORY_CAFE = "CE7"  # 카페
CATEGORY_TOURIST_ATTRACTION = "AT4"  # 관광명소
CATEGORY_CULTURAL_FACILITY = "CT1"  # 문화시설

_BASE_URL = "https://dapi.kakao.com/v2/local/search"
_TIMEOUT_SECONDS = 5
_MAX_RADIUS = 20_000
_MAX_PAGE_SIZE = 15
_MAX_RESULTS = 45


class KakaoLocalError(Exception):
    """카카오 로컬 API 호출 또는 응답 오류."""


class KakaoAuthenticationError(KakaoLocalError):
    """API 키가 없거나 인증에 실패한 경우."""


class KakaoQuotaError(KakaoLocalError):
    """API 호출 한도를 초과한 경우."""


# 환경변수 또는 모듈 옆 .env 파일에서 API 키를 읽는다.
def _read_api_key() -> str:
    """환경변수를 우선하고 없으면 .env에서 API 키를 반환한다."""
    api_key = os.environ.get("KAKAO_REST_API_KEY", "").strip()
    if api_key:
        return api_key

    env_path = Path(__file__).resolve().with_name(".env")
    try:
        lines = env_path.read_text(encoding="utf-8-sig").splitlines()
    except FileNotFoundError:
        raise KakaoAuthenticationError(
            "환경변수 또는 모듈 옆 .env에 KAKAO_REST_API_KEY가 필요합니다."
        ) from None
    except (OSError, UnicodeError) as exc:
        raise KakaoLocalError(".env 파일을 읽을 수 없습니다.") from exc

    for line in lines:
        line = line.strip()
        if line.startswith("export "):
            line = line[7:].lstrip()
        name, separator, value = line.partition("=")
        if separator and name.strip() == "KAKAO_REST_API_KEY":
            try:
                parts = shlex.split(value, comments=True)
            except ValueError as exc:
                raise KakaoAuthenticationError(".env의 API 키 형식이 올바르지 않습니다.") from exc
            if len(parts) != 1 or not parts[0].strip():
                raise KakaoAuthenticationError(".env의 API 키가 비어 있거나 형식이 올바르지 않습니다.")
            return parts[0].strip()

    raise KakaoAuthenticationError(".env에 KAKAO_REST_API_KEY가 없습니다.")


# 경도와 위도가 유효한 범위인지 확인한다.
def _validate_coordinates(x: float, y: float) -> None:
    """경도와 위도가 유효하지 않으면 ValueError를 발생시킨다."""
    if not math.isfinite(x) or not -180 <= x <= 180:
        raise ValueError("경도 x는 -180 이상 180 이하여야 합니다.")
    if not math.isfinite(y) or not -90 <= y <= 90:
        raise ValueError("위도 y는 -90 이상 90 이하여야 합니다.")


# 검색 좌표, 반경, 페이지 및 결과 수를 확인한다.
def _validate_search(x: float, y: float, radius: int, page: int, size: int) -> None:
    """카카오 로컬 검색 인자의 범위를 확인한다."""
    _validate_coordinates(x, y)
    if type(radius) is not int or not 1 <= radius <= _MAX_RADIUS:
        raise ValueError("radius는 1~20000m의 정수여야 합니다.")
    if type(page) is not int or not 1 <= page <= 45:
        raise ValueError("page는 1~45의 정수여야 합니다.")
    if type(size) is not int or not 1 <= size <= _MAX_PAGE_SIZE:
        raise ValueError("size는 1~15의 정수여야 합니다.")


# 장소 응답의 거리 필드를 숫자로 변환한다.
def _distance(place: dict[str, Any]) -> float:
    """장소의 거리(m)를 반환하고 잘못된 응답은 거부한다."""
    try:
        distance = float(place["distance"])
    except (KeyError, TypeError, ValueError) as exc:
        raise KakaoLocalError("장소 응답에 유효한 distance가 없습니다.") from exc
    if not math.isfinite(distance) or distance < 0:
        raise KakaoLocalError("장소 응답에 유효하지 않은 distance가 있습니다.")
    return distance


# API에 요청하고 일시적인 네트워크 및 서버 오류를 한 번 재시도한다.
def _request(endpoint: str, params: dict[str, Any]) -> dict[str, Any]:
    """인증된 GET 요청을 보내고 JSON 응답을 반환한다."""
    api_key = _read_api_key()

    for attempt in range(2):
        try:
            response = requests.get(
                f"{_BASE_URL}/{endpoint}.json",
                headers={"Authorization": f"KakaoAK {api_key}"},
                params=params,
                timeout=_TIMEOUT_SECONDS,
            )
        except (requests.Timeout, requests.ConnectionError) as exc:
            if attempt == 0:
                continue
            raise KakaoLocalError("카카오 로컬 API 연결에 실패했습니다.") from exc
        except requests.RequestException as exc:
            raise KakaoLocalError("카카오 로컬 API 요청에 실패했습니다.") from exc

        if response.status_code == 401:
            raise KakaoAuthenticationError("카카오 REST API 키 인증에 실패했습니다.")
        if response.status_code == 429:
            raise KakaoQuotaError("카카오 로컬 API 호출 한도를 초과했습니다.")
        if 500 <= response.status_code < 600 and attempt == 0:
            continue
        if not 200 <= response.status_code < 300:
            raise KakaoLocalError(f"카카오 로컬 API 오류: HTTP {response.status_code}")
        try:
            result = response.json()
        except ValueError as exc:
            raise KakaoLocalError("카카오 로컬 API 응답이 JSON이 아닙니다.") from exc
        if not isinstance(result, dict):
            raise KakaoLocalError("카카오 로컬 API 응답 형식이 올바르지 않습니다.")
        return result

    raise KakaoLocalError("카카오 로컬 API 요청에 실패했습니다.")


# 공통 검색 요청을 보내고 반경 안의 장소를 거리순으로 정렬한다.
def _search(
    endpoint: str,
    search_params: dict[str, str],
    x: float,
    y: float,
    radius: int,
    page: int,
    size: int,
) -> dict[str, Any]:
    """검색 결과의 meta와 반경 내 documents를 반환한다."""
    _validate_search(x, y, radius, page, size)
    params: dict[str, Any] = {
        **search_params,
        "x": x,
        "y": y,
        "radius": radius,
        "page": page,
        "size": size,
        "sort": "distance",
    }
    result = _request(endpoint, params)
    documents = result.get("documents")
    if not isinstance(result.get("meta"), dict) or not isinstance(documents, list):
        raise KakaoLocalError("카카오 로컬 API 응답에 meta 또는 documents가 없습니다.")
    places: list[dict[str, Any]] = []
    for place in documents:
        if not isinstance(place, dict):
            raise KakaoLocalError("장소 응답 형식이 올바르지 않습니다.")
        if _distance(place) <= radius:
            places.append(place)
    result["documents"] = sorted(places, key=_distance)
    return result


# 검색어로 주변 장소 한 페이지를 검색한다.
def search_keyword(
    query: str, x: float, y: float, radius: int, page: int = 1, size: int = 15
) -> dict[str, Any]:
    """키워드 검색 결과를 거리순으로 반환한다."""
    if not query.strip():
        raise ValueError("검색어를 입력해야 합니다.")
    return _search("keyword", {"query": query}, x, y, radius, page, size)


# 카테고리 코드로 주변 장소 한 페이지를 검색한다.
def search_category(
    category_group_code: str,
    x: float,
    y: float,
    radius: int,
    page: int = 1,
    size: int = 15,
) -> dict[str, Any]:
    """카테고리 검색 결과를 거리순으로 반환한다."""
    if not category_group_code.strip():
        raise ValueError("카테고리 그룹 코드를 입력해야 합니다.")
    return _search(
        "category", {"category_group_code": category_group_code},
        x, y, radius, page, size,
    )


# 검색 함수를 반복 호출해 최대 45개 장소를 모은다.
def collect_all_pages(
    search_page: Callable[[int, int], dict[str, Any]],
) -> list[dict[str, Any]]:
    """(page, size)를 받는 검색 함수로 페이지를 모아 거리순으로 반환한다."""
    places: list[dict[str, Any]] = []
    for page in range(1, _MAX_RESULTS // _MAX_PAGE_SIZE + 1):
        result = search_page(page, _MAX_PAGE_SIZE)
        meta = result.get("meta")
        documents = result.get("documents")
        if not isinstance(meta, dict) or not isinstance(documents, list):
            raise KakaoLocalError("페이지 응답에 meta 또는 documents가 없습니다.")
        is_end = meta.get("is_end")
        pageable_count = meta.get("pageable_count")
        if (
            type(is_end) is not bool
            or type(pageable_count) is not int
            or pageable_count < 0
        ):
            raise KakaoLocalError("페이지 응답의 is_end 또는 pageable_count가 올바르지 않습니다.")
        if any(not isinstance(place, dict) for place in documents):
            raise KakaoLocalError("장소 응답 형식이 올바르지 않습니다.")
        places.extend(documents)
        if is_end or page * _MAX_PAGE_SIZE >= min(pageable_count, _MAX_RESULTS):
            break
    return sorted(places[:_MAX_RESULTS], key=_distance)


# 프론트엔드에서 받은 사용자 위치를 기준으로 500m 이내 장소를 검색한다.
def search_nearby(query: str, longitude: float, latitude: float) -> list[dict[str, Any]]:
    """검색어와 사용자 경도·위도로 500m 이내 장소를 최대 45개 반환한다."""
    return collect_all_pages(
        lambda page, size: search_keyword(
            query, longitude, latitude, 500, page, size
        )
    )


# 두 좌표 사이의 직선 거리를 미터로 계산한다.
def haversine_distance(x1: float, y1: float, x2: float, y2: float) -> float:
    """경도와 위도 쌍 사이의 직선 거리를 미터로 반환한다."""
    _validate_coordinates(x1, y1)
    _validate_coordinates(x2, y2)
    lat1, lat2 = math.radians(y1), math.radians(y2)
    delta_lat = lat2 - lat1
    delta_lon = math.radians(x2 - x1)
    a = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * 6_371_000 * math.asin(math.sqrt(min(1.0, a)))


# 직선 거리를 이용해 분 단위 도보 시간을 추정한다.
def estimate_walking_minutes(distance_m: float) -> float:
    """분당 80m로 추정하며 실제 도로 경로를 반영하지 않는다."""
    if not math.isfinite(distance_m) or distance_m < 0:
        raise ValueError("거리는 0 이상의 유한한 값이어야 합니다.")
    return distance_m / 80


if __name__ == "__main__":
    city_hall_x, city_hall_y = 126.9780, 37.5665
    results = collect_all_pages(
        lambda page, size: search_keyword(
            "코인노래방", city_hall_x, city_hall_y, 1000, page, size
        )
    )
    for place in results:
        distance = haversine_distance(
            city_hall_x, city_hall_y, float(place["x"]), float(place["y"])
        )
        print(
            f'{place["place_name"]}: 직선 {distance:.0f}m, '
            f'도보 약 {estimate_walking_minutes(distance):.1f}분'
        )
