import math


def _cross(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _on_segment(point, a, b):
    return (
        abs(_cross(a, b, point)) < 1e-12
        and min(a[0], b[0]) - 1e-10 <= point[0] <= max(a[0], b[0]) + 1e-10
        and min(a[1], b[1]) - 1e-10 <= point[1] <= max(a[1], b[1]) + 1e-10
    )


def _intersects(a, b, c, d):
    ab_c, ab_d = _cross(a, b, c), _cross(a, b, d)
    cd_a, cd_b = _cross(c, d, a), _cross(c, d, b)
    return (
        (ab_c * ab_d < 0 and cd_a * cd_b < 0)
        or _on_segment(c, a, b)
        or _on_segment(d, a, b)
        or _on_segment(a, c, d)
        or _on_segment(b, c, d)
    )


def validate_shape(points, polygon=False):
    minimum = 3 if polygon else 2
    if not isinstance(points, list) or not minimum <= len(points) <= 200:
        raise ValueError(f"Dibuja entre {minimum} y 200 puntos.")
    normalized = []
    for item in points:
        if not isinstance(item, dict):
            raise ValueError("El dibujo contiene una coordenada inválida.")
        lat, lng = item.get("lat"), item.get("lng")
        if (
            isinstance(lat, bool) or isinstance(lng, bool)
            or not isinstance(lat, (int, float)) or not isinstance(lng, (int, float))
            or not math.isfinite(lat) or not math.isfinite(lng)
            or not -85 <= lat <= 85 or not -180 <= lng <= 180
        ):
            raise ValueError("El dibujo contiene una coordenada inválida.")
        normalized.append({"lat": round(lat, 6), "lng": round(lng, 6)})
    vertices = [(p["lng"], p["lat"]) for p in normalized]
    if len(set(vertices)) != len(vertices):
        raise ValueError("El dibujo no puede repetir puntos.")
    if max(p[0] for p in vertices) - min(p[0] for p in vertices) > 180:
        raise ValueError("El dibujo no puede cruzar la línea internacional de cambio de fecha.")
    triples = (
        [(vertices[i - 1], vertices[i], vertices[(i + 1) % len(vertices)]) for i in range(len(vertices))]
        if polygon else list(zip(vertices, vertices[1:], vertices[2:]))
    )
    if any(_on_segment(c, a, b) or _on_segment(a, b, c) for a, b, c in triples):
        raise ValueError("El dibujo no puede retroceder sobre sí mismo.")
    edges = list(zip(vertices, vertices[1:] + vertices[:1])) if polygon else list(zip(vertices, vertices[1:]))
    for i, (a, b) in enumerate(edges):
        for j in range(i + 1, len(edges)):
            if j == i + 1 or (polygon and i == 0 and j == len(edges) - 1):
                continue
            if _intersects(a, b, *edges[j]):
                raise ValueError("El dibujo no puede cruzarse a sí mismo.")
    if polygon and abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in edges)) < 1e-12:
        raise ValueError("La zona debe encerrar un área.")
    return normalized


def contains(polygon, latitude, longitude):
    point = (float(longitude), float(latitude))
    vertices = [(p["lng"], p["lat"]) for p in polygon]
    inside = False
    for a, b in zip(vertices, vertices[1:] + vertices[:1]):
        if _on_segment(point, a, b):
            return True
        if (a[1] > point[1]) != (b[1] > point[1]):
            intersection_x = a[0] + (point[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
            if point[0] < intersection_x:
                inside = not inside
    return inside


def covers_path(polygon, path):
    vertices = [(p["lng"], p["lat"]) for p in polygon]
    for start, end in zip(path, path[1:]):
        a = (start["lng"], start["lat"])
        b = (end["lng"], end["lat"])
        dx, dy = b[0] - a[0], b[1] - a[1]
        length_squared = dx * dx + dy * dy
        cuts = [0.0, 1.0]
        for c, d in zip(vertices, vertices[1:] + vertices[:1]):
            sx, sy = d[0] - c[0], d[1] - c[1]
            determinant = dx * sy - dy * sx
            if abs(determinant) < 1e-14:
                if abs(_cross(a, b, c)) < 1e-12:
                    cuts.extend(
                        max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length_squared))
                        for p in (c, d)
                    )
                continue
            t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / determinant
            u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / determinant
            if 0 <= t <= 1 and 0 <= u <= 1:
                cuts.append(t)
        cuts.sort()
        for left, right in zip(cuts, cuts[1:]):
            t = (left + right) / 2
            if not contains(polygon, a[1] + t * dy, a[0] + t * dx):
                return False
        if not contains(polygon, a[1], a[0]) or not contains(polygon, b[1], b[0]):
            return False
    return True


def position_on_path(path, latitude, longitude):
    ambiguity_tolerance = 1 / 111_195
    scale = math.cos(math.radians(path[0]["lat"]))
    x, y = float(longitude) * scale, float(latitude)
    vertices = [(p["lng"] * scale, p["lat"]) for p in path]
    best_distance = float("inf")
    best_position = 0.0
    ambiguous = False
    traversed = 0.0
    for a, b in zip(vertices, vertices[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        length_squared = dx * dx + dy * dy
        length = math.sqrt(length_squared)
        fraction = max(0.0, min(1.0, ((x - a[0]) * dx + (y - a[1]) * dy) / length_squared))
        distance = math.hypot(x - (a[0] + fraction * dx), y - (a[1] + fraction * dy))
        position = traversed + fraction * length
        if distance < best_distance - ambiguity_tolerance:
            best_distance, best_position = distance, traversed + fraction * length
            ambiguous = False
        elif abs(distance - best_distance) <= ambiguity_tolerance and abs(position - best_position) > ambiguity_tolerance:
            ambiguous = True
        traversed += length
    return None if ambiguous else best_position
