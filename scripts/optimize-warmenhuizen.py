"""Find a minimum additional disk cover of the site's residential addresses."""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import linprog, Bounds, LinearConstraint, milp, minimize
from scipy.sparse import csc_matrix
from scipy.spatial import cKDTree

DATA = Path(__file__).resolve().parents[1] / 'data/places/warmenhuizen'
EARTH = 6371000
RADIUS = 150


def unit_vectors(points):
    lat, lon = np.radians([[p['lat'], p['lon']] for p in points]).T
    return np.column_stack((np.cos(lat)*np.cos(lon), np.cos(lat)*np.sin(lon), np.sin(lat)))


def projected_data():
    houses = unit_vectors(json.loads((DATA / 'house-map.json').read_text()))
    sites = json.loads((DATA / 'container-locations.json').read_text())
    fixed = [s for s in sites if (s.get('access') or {}).get('scope') != 'private'
             and any(t['type'] in ('rest', 'semi-rest') and t['status'] == 'existing'
                     for t in s['streams'])]
    existing = unit_vectors(fixed)
    # Orthogonal projection onto a local plane can only shorten great-circle distances.
    up = houses.mean(axis=0)
    up /= np.linalg.norm(up)
    east = np.cross([0, 0, 1], up)
    east /= np.linalg.norm(east)
    basis = np.array([east, np.cross(up, east), up]).T
    distances = cKDTree(existing).query(houses)[0]
    needed = distances > 2*np.sin(RADIUS / (2*EARTH))
    xy = EARTH * houses @ basis[:, :2]
    print('Houses, remaining, fixed:', len(xy), needed.sum(), len(fixed))
    return xy, needed, EARTH * existing @ basis[:, :2], basis, fixed


def candidates(xy, radius):
    # A nonempty intersection of equal closed disks contains a pairwise
    # boundary intersection unless all their centres coincide.
    tree = cKDTree(xy)
    i, j = tree.query_pairs(2*radius, output_type='ndarray').T
    midpoint = (xy[i] + xy[j]) / 2
    delta = (xy[i] - xy[j]) / 2
    offset = delta[:, ::-1] * [-1, 1] * np.sqrt(
        np.maximum(0, radius**2 / (delta**2).sum(axis=1) - 1))[:, None]
    centers = np.vstack((xy, midpoint + offset, midpoint - offset))
    masks = {}
    for start in range(0, len(centers), 2048):
        batch = centers[start:start + 2048]
        groups = tree.query_ball_point(batch, radius + 1e-7)
        bits = np.zeros((len(batch), len(xy)), dtype=np.uint8)
        bits[np.repeat(np.arange(len(batch)), list(map(len, groups))), np.concatenate(groups)] = 1
        for bitrow, center in zip(np.packbits(bits, axis=1, bitorder='little'), batch):
            masks[int.from_bytes(bitrow, 'little')] = center
    return masks


def indices(mask):
    while mask:
        bit = mask & -mask
        yield bit.bit_length() - 1
        mask ^= bit


def maximal(masks, n):
    # Remove subsets. Any superset occurs in the shortest posting list.
    by_point = [[] for _ in range(n)]
    result = []
    for mask in sorted(masks, key=int.bit_count, reverse=True):
        postings = [by_point[i] for i in indices(mask)]
        if any(mask & old == mask for old in min(postings, key=len)):
            continue
        result.append(mask)
        for posting in postings:
            posting.append(mask)
    return result


def coverage_matrix(columns, size):
    rows = [i for col in columns for i in indices(col)]
    offsets = np.cumsum([0] + list(map(int.bit_count, columns)))
    return csc_matrix((np.ones(len(rows)), rows, offsets), shape=(size, len(columns)))


def solve(xy, masks, all_sets):
    # Start with a sparse sample. Violated constraints are added lazily.
    active = 0
    distances = np.full(len(xy), np.inf)
    while distances.max() > 57:
        i = int(distances.argmax())
        active |= 1 << i
        distances = np.minimum(distances, np.linalg.norm(xy-xy[i], axis=1))
    while True:
        representatives = {mask & active: mask for mask in reversed(all_sets) if mask & active}
        columns = maximal(representatives, len(xy))
        matrix = coverage_matrix(columns, len(xy))
        print('Addresses, candidates:', active.bit_count(), len(columns))
        result = milp(np.ones(len(columns)), integrality=1, bounds=Bounds(0, 1),
                      constraints=LinearConstraint(matrix.tocsr()[list(indices(active))], 1, np.inf),
                      options={'mip_rel_gap': 0, 'time_limit': 90})
        if not result.success:
            raise RuntimeError(result)
        chosen = [representatives[c] for c, v in zip(columns, result.x) if v > .5]
        covered = 0
        for mask in chosen:
            covered |= mask
        print('Lower bound, remaining:', len(chosen), len(xy)-covered.bit_count())
        if covered.bit_count() == len(xy):
            return np.array([masks[col] for col in chosen])
        active |= ((1 << len(xy))-1) ^ covered


def lower_bound(xy, columns):
    # Every possible disk can collect at most one unit of weight.
    matrix = coverage_matrix(columns, len(xy))
    result = linprog(-np.ones(len(xy)), A_ub=matrix.T, b_ub=np.ones(len(columns)), method='highs-ipm')
    if not result.success:
        raise RuntimeError(result)
    weights = np.rint(result.x * 100000).astype(int)
    limit = int((matrix.T @ weights).max())
    print('Bound:', weights.sum()/limit, 'support:', np.count_nonzero(weights), 'limit:', limit)
    return weights, limit


def refine(points, existing, centers):
    # Local improvement: alternate nearest assignment and constrained geometric medians.
    previous = None
    for _ in range(60):
        labels = cKDTree(np.vstack((centers, existing))).query(points)[1]
        if np.array_equal(previous, labels):
            break
        previous = labels
        for i, center in enumerate(centers):
            group = points[labels == i]

            def distances(x):
                return np.linalg.norm(group-x, axis=1)

            def mean(x):
                return distances(x).mean()

            for margin in (1, .2, .02, .001):
                result = minimize(mean, center, method='SLSQP', constraints={
                    'type': 'ineq', 'fun': lambda x: RADIUS - margin - distances(x)})
                if distances(result.x).max() < RADIUS - margin/2:
                    centers[i] = result.x
                    break
    return centers


def coordinates(centers, basis):
    z = np.sqrt(EARTH**2 - (centers**2).sum(axis=1))
    x, y, z = (np.column_stack((centers, z)) @ basis.T).T
    return sorted([{'lat': round(float(lat), 8), 'lon': round(float(lon), 8)}
                   for lat, lon in zip(np.degrees(np.arcsin(z/EARTH)), np.degrees(np.arctan2(y, x)))],
                  key=lambda p: -p['lat'])


def main():
    points, needed, existing, basis, fixed = projected_data()
    unique, first = np.unique(points[needed], axis=0, return_index=True)
    # A tiny outward tolerance favours the lower bound. Check the actual
    # (rounded) solution separately using the site's great-circle metric.
    masks = candidates(unique, RADIUS + 1e-6)
    columns = maximal(masks, len(unique))
    centers = solve(unique, masks, columns)
    sites = coordinates(refine(points, existing, centers), basis)
    weights, limit = lower_bound(unique, columns)
    divisor = int(np.gcd.reduce(np.append(weights, limit)))
    houses = json.loads((DATA / 'house-map.json').read_text())
    ids = np.flatnonzero(needed)[first]
    proof = {houses[ids[i]]['id']: int(w // divisor) for i, w in enumerate(weights) if w}
    if not (len(sites)-1)*limit < weights.sum() <= len(sites)*limit:
        raise RuntimeError('No matching lower bound')
    output = {'radius': RADIUS, 'fixedIds': [s['id'] for s in fixed],
              'centers': sites, 'maxWeight': limit // divisor, 'weights': proof}
    (DATA / 'optimal-cover.json').write_text(json.dumps(output, indent=2) + '\n')


if __name__ == '__main__':
    main()
