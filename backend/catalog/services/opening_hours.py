from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone


_DAYS = ("MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN")
_COSTA_RICA = ZoneInfo("America/Costa_Rica")


def _minutes(value):
    if isinstance(value, str):
        value = value.split(":")
    if (
        not isinstance(value, list)
        or len(value) != 2
        or not all(
            isinstance(part, str) and part.isascii() and part.isdigit() and len(part) <= 2
            for part in value
        )
    ):
        return None
    hour, minute = map(int, value)
    if hour > 23 or minute > 59:
        return None
    return hour * 60 + minute


def _schedule_is_open(opening_times, local_now):
    today = _DAYS[local_now.weekday()]
    previous = _DAYS[(local_now.weekday() - 1) % 7]
    current = local_now.hour * 60 + local_now.minute
    if not isinstance(opening_times, list):
        return False
    for day in opening_times:
        if not isinstance(day, dict) or not isinstance(day.get("day"), str):
            continue
        name = day["day"].strip()[:3].upper()
        slots = day.get("times")
        if not isinstance(slots, list):
            continue
        for slot in slots:
            if not isinstance(slot, dict):
                continue
            start = _minutes(slot.get("startTime"))
            end = _minutes(slot.get("endTime"))
            if start is None or end is None or start == end:
                continue
            if start < end and name == today and start <= current < end:
                return True
            if start > end and (
                (name == today and current >= start)
                or (name == previous and current < end)
            ):
                return True
    return False


def next_schedule_transition(opening_times, now=None):
    local_now = timezone.localtime(now or timezone.now(), _COSTA_RICA)
    candidates = set()
    if not isinstance(opening_times, list):
        return None
    for offset in range(-1, 9):
        date = local_now.date() + timedelta(days=offset)
        name = _DAYS[date.weekday()]
        for day in opening_times:
            if not isinstance(day, dict) or not isinstance(day.get("day"), str):
                continue
            if day["day"].strip()[:3].upper() != name or not isinstance(day.get("times"), list):
                continue
            for slot in day["times"]:
                if not isinstance(slot, dict):
                    continue
                start = _minutes(slot.get("startTime"))
                end = _minutes(slot.get("endTime"))
                if start is None or end is None or start == end:
                    continue
                for minutes, day_offset in ((start, 0), (end, int(end < start))):
                    boundary = datetime.combine(
                        date + timedelta(days=day_offset),
                        time(minutes // 60, minutes % 60),
                        _COSTA_RICA,
                    )
                    if boundary > local_now:
                        candidates.add(boundary)
    for boundary in sorted(candidates):
        if _schedule_is_open(opening_times, boundary - timedelta(microseconds=1)) != _schedule_is_open(opening_times, boundary):
            return boundary
    return None


def restaurant_is_open(restaurant, now=None):
    if not restaurant.is_active or not restaurant.is_available:
        return False
    now = now or timezone.now()
    if restaurant.opening_override is not None and (
        restaurant.opening_override_until is None or now < restaurant.opening_override_until
    ):
        return restaurant.opening_override
    return _schedule_is_open(restaurant.opening_times, timezone.localtime(now, _COSTA_RICA))
