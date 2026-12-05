// A small mesh simplifier for the pack tools (no packages needed): quadric-error edge collapse
// (Garland & Heckbert 1997) on the mesh welded by position, so texture seams move as one and never crack
// open. Half-edge collapses: a point moves onto a neighbouring point; each of its texture-coordinate copies
// ("wedges") goes to the neighbour's wedge with the nearest texture coordinates. Open edges (true borders)
// are guarded; collapses that would flip a face are refused.
//   g++ -O2 -std=c++17 -o simplify simplify.cpp && ./simplify in.bin out.bin <target triangles> [open-edge guard] [seam weight]
// in.bin / out.bin: uint32 nv, uint32 ni, float pos[nv*3], float uv[nv*2], float nrm[nv*3], uint32 idx[ni]
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <string>
#include <cmath>
#include <vector>
#include <queue>
#include <unordered_map>
#include <algorithm>
using namespace std;
struct Q { double a[10] = {0}; // plane quadric: a b c d -> aa ab ac ad bb bc bd cc cd dd
  void add(const Q& o) { for (int i = 0; i < 10; i++) a[i] += o.a[i]; }
  void plane(double x, double y, double z, double d, double w) {
    a[0] += w * x * x; a[1] += w * x * y; a[2] += w * x * z; a[3] += w * x * d; a[4] += w * y * y;
    a[5] += w * y * z; a[6] += w * y * d; a[7] += w * z * z; a[8] += w * z * d; a[9] += w * d * d; }
  double eval(const float* p) const { double x = p[0], y = p[1], z = p[2];
    return a[0] * x * x + 2 * a[1] * x * y + 2 * a[2] * x * z + 2 * a[3] * x + a[4] * y * y + 2 * a[5] * y * z + 2 * a[6] * y + a[7] * z * z + 2 * a[8] * z + a[9]; }
};
int main(int argc, char** argv) {
  if (argc < 4) { fprintf(stderr, "usage: simplify in out target [guard]\n"); return 1; }
  FILE* f = fopen(argv[1], "rb"); uint32_t nv, ni; if (!f || fread(&nv, 4, 1, f) != 1 || fread(&ni, 4, 1, f) != 1) return 1;
  vector<float> P(nv * 3), U(nv * 2), N(nv * 3); vector<uint32_t> I(ni);
  if (fread(P.data(), 4, nv * 3, f) + fread(U.data(), 4, nv * 2, f) + fread(N.data(), 4, nv * 3, f) + fread(I.data(), 4, ni, f) != nv * 8 + ni) return 1; fclose(f);
  size_t target = atol(argv[3]); double guard = argc > 4 ? atof(argv[4]) : 1.0;
  size_t nf = ni / 3;
  // Weld by position: cls[v] is the point a vertex (wedge) belongs to.
  vector<uint32_t> cls(nv); uint32_t nc = 0;
  { unordered_map<string, uint32_t> m; m.reserve(nv * 2);
    for (uint32_t v = 0; v < nv; v++) { string k((const char*)&P[v * 3], 12); auto it = m.find(k); if (it == m.end()) { m.emplace(k, nc); cls[v] = nc++; } else cls[v] = it->second; } }
  vector<float> CP(nc * 3); vector<vector<uint32_t>> wedges(nc);
  for (uint32_t v = 0; v < nv; v++) { memcpy(&CP[cls[v] * 3], &P[v * 3], 12); wedges[cls[v]].push_back(v); }
  // Faces: their wedges (W) change as points collapse; a face's point is cls of its wedge.
  vector<uint32_t> W(I); vector<char> alive(nf, 1); vector<vector<uint32_t>> cf(nc);
  vector<Q> q(nc);
  for (size_t t = 0; t < nf; t++) {
    uint32_t a = cls[W[t * 3]], b = cls[W[t * 3 + 1]], c = cls[W[t * 3 + 2]];
    if (a == b || b == c || a == c) { alive[t] = 0; continue; }
    const float *pa = &CP[a * 3], *pb = &CP[b * 3], *pc = &CP[c * 3];
    double u[3] = {pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]}, w[3] = {pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]};
    double n[3] = {u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]}, l = sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    if (l < 1e-20) { for (uint32_t x : {a, b, c}) cf[x].push_back(t); continue; }
    double area = l * 0.5; for (int i = 0; i < 3; i++) n[i] /= l;
    Q fq; fq.plane(n[0], n[1], n[2], -(n[0] * pa[0] + n[1] * pa[1] + n[2] * pa[2]), area);
    for (uint32_t x : {a, b, c}) { q[x].add(fq); cf[x].push_back(t); }
  }
  // Open edges of the welded mesh (true borders): a guard plane through the edge, upright to its face.
  { unordered_map<uint64_t, int> cnt; cnt.reserve(nf * 4);
    auto key = [](uint32_t a, uint32_t b) { return a < b ? ((uint64_t)a << 32) | b : ((uint64_t)b << 32) | a; };
    for (size_t t = 0; t < nf; t++) if (alive[t]) for (int k = 0; k < 3; k++) cnt[key(cls[W[t * 3 + k]], cls[W[t * 3 + (k + 1) % 3]])]++;
    for (size_t t = 0; t < nf; t++) if (alive[t] && guard > 0) for (int k = 0; k < 3; k++) {
      uint32_t a = cls[W[t * 3 + k]], b = cls[W[t * 3 + (k + 1) % 3]], c = cls[W[t * 3 + (k + 2) % 3]];
      if (cnt[key(a, b)] != 1) continue;
      const float *pa = &CP[a * 3], *pb = &CP[b * 3], *pc = &CP[c * 3];
      double e[3] = {pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]}, w[3] = {pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]};
      double fn[3] = {e[1] * w[2] - e[2] * w[1], e[2] * w[0] - e[0] * w[2], e[0] * w[1] - e[1] * w[0]};
      double g[3] = {e[1] * fn[2] - e[2] * fn[1], e[2] * fn[0] - e[0] * fn[2], e[0] * fn[1] - e[1] * fn[0]}, gl = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]);
      if (gl < 1e-20) continue; for (int i = 0; i < 3; i++) g[i] /= gl;
      double el2 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
      Q gq; gq.plane(g[0], g[1], g[2], -(g[0] * pa[0] + g[1] * pa[1] + g[2] * pa[2]), guard * el2);
      q[a].add(gq); q[b].add(gq);
    } }
  vector<uint32_t> rep(nc); for (uint32_t i = 0; i < nc; i++) rep[i] = i;
  auto find = [&](uint32_t c) { while (rep[c] != c) c = rep[c] = rep[rep[c]]; return c; };
  vector<uint32_t> stamp(nc, 0);
  struct E { double cost; uint32_t from, to, sf, st; bool operator<(const E& o) const { return cost > o.cost; } };
  priority_queue<E> heap;
  // Moving a point on a texture seam (several wedges) costs extra, by the square of the move: seams move last.
  double seamW = argc > 5 ? atof(argv[5]) : 0.05;
  auto cost = [&](uint32_t a, uint32_t b) { Q s = q[a]; s.add(q[b]); double c = s.eval(&CP[b * 3]);
    if (wedges[a].size() > 1) { double dx = CP[a * 3] - CP[b * 3], dy = CP[a * 3 + 1] - CP[b * 3 + 1], dz = CP[a * 3 + 2] - CP[b * 3 + 2]; c += seamW * (dx * dx + dy * dy + dz * dz); }
    return c; };
  auto push = [&](uint32_t a, uint32_t b) { double c1 = cost(a, b), c2 = cost(b, a); if (c1 <= c2) heap.push({c1, a, b, stamp[a], stamp[b]}); else heap.push({c2, b, a, stamp[b], stamp[a]}); };
  for (size_t t = 0; t < nf; t++) if (alive[t]) for (int k = 0; k < 3; k++) { uint32_t a = cls[W[t * 3 + k]], b = cls[W[t * 3 + (k + 1) % 3]]; if (a < b) push(a, b); }
  size_t live = 0; for (size_t t = 0; t < nf; t++) live += alive[t];
  auto pc = [&](uint32_t t, int k) { return find(cls[W[t * 3 + k]]); };
  auto normal = [&](uint32_t t, uint32_t from, uint32_t to, double* n) {
    const float* p[3]; for (int k = 0; k < 3; k++) { uint32_t c = pc(t, k); if (c == from) c = to; p[k] = &CP[c * 3]; }
    double u[3] = {p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]}, w[3] = {p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]};
    n[0] = u[1] * w[2] - u[2] * w[1]; n[1] = u[2] * w[0] - u[0] * w[2]; n[2] = u[0] * w[1] - u[1] * w[0];
    double l = sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]); if (l < 1e-24) return false; for (int i = 0; i < 3; i++) n[i] /= l; return true; };
  while (live > target && !heap.empty()) {
    E e = heap.top(); heap.pop();
    uint32_t a = e.from, b = e.to;
    if (a == b || find(a) != a || find(b) != b || stamp[a] != e.sf || stamp[b] != e.st) continue;
    bool ok = true;
    for (uint32_t t : cf[a]) { if (!alive[t]) continue; bool hasB = false; for (int k = 0; k < 3; k++) if (pc(t, k) == b) hasB = true; if (hasB) continue;
      double n0[3], n1[3]; if (!normal(t, ~0u, ~0u, n0)) continue; if (!normal(t, a, b, n1)) { ok = false; break; }
      if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.2) { ok = false; break; } }
    if (!ok) continue;
    // a's wedges -> b's: the one sharing a face with it, else the nearest in texture coordinates
    unordered_map<uint32_t, uint32_t> wmap;
    for (uint32_t t : cf[a]) { if (!alive[t]) continue; int ka = -1, kb = -1; for (int k = 0; k < 3; k++) { uint32_t c = pc(t, k); if (c == a) ka = k; else if (c == b) kb = k; }
      if (ka >= 0 && kb >= 0) wmap.emplace(W[t * 3 + ka], W[t * 3 + kb]); }
    for (uint32_t wa : wedges[a]) if (!wmap.count(wa)) { double best = 1e30; uint32_t bw = wedges[b][0];
      for (uint32_t wb : wedges[b]) { double du = U[wa * 2] - U[wb * 2], dv = U[wa * 2 + 1] - U[wb * 2 + 1], d = du * du + dv * dv; if (d < best) { best = d; bw = wb; } }
      wmap[wa] = bw; }
    rep[a] = b; q[b].add(q[a]); stamp[b]++;
    for (uint32_t t : cf[a]) { if (!alive[t]) continue;
      for (int k = 0; k < 3; k++) { auto it = wmap.find(W[t * 3 + k]); if (it != wmap.end() && pc(t, k) == b) W[t * 3 + k] = it->second; }
      uint32_t x = pc(t, 0), y = pc(t, 1), z = pc(t, 2);
      if (x == y || y == z || x == z) { alive[t] = 0; live--; } else cf[b].push_back(t); }
    cf[a].clear(); cf[a].shrink_to_fit(); wedges[a].clear();
    if (cf[b].size() > 48) { vector<uint32_t> k2; for (uint32_t t : cf[b]) if (alive[t]) k2.push_back(t); sort(k2.begin(), k2.end()); k2.erase(unique(k2.begin(), k2.end()), k2.end()); cf[b].swap(k2); }
    vector<uint32_t> nb; for (uint32_t t : cf[b]) if (alive[t]) for (int k = 0; k < 3; k++) { uint32_t c = pc(t, k); if (c != b) nb.push_back(c); }
    sort(nb.begin(), nb.end()); nb.erase(unique(nb.begin(), nb.end()), nb.end());
    for (uint32_t c : nb) push(b, c);
  }
  // Out: the wedges still used; each at its point's position.
  vector<int64_t> nid(nv, -1); vector<float> oP, oU, oN; vector<uint32_t> oI;
  for (size_t t = 0; t < nf; t++) if (alive[t]) for (int k = 0; k < 3; k++) {
    uint32_t w = W[t * 3 + k];
    if (nid[w] < 0) { nid[w] = oP.size() / 3; uint32_t c = find(cls[w]); for (int i = 0; i < 3; i++) { oP.push_back(CP[c * 3 + i]); oN.push_back(N[w * 3 + i]); } oU.push_back(U[w * 2]); oU.push_back(U[w * 2 + 1]); }
    oI.push_back(nid[w]);
  }
  uint32_t onv = oP.size() / 3, oni = oI.size();
  FILE* g = fopen(argv[2], "wb"); fwrite(&onv, 4, 1, g); fwrite(&oni, 4, 1, g);
  fwrite(oP.data(), 4, oP.size(), g); fwrite(oU.data(), 4, oU.size(), g); fwrite(oN.data(), 4, oN.size(), g); fwrite(oI.data(), 4, oI.size(), g); fclose(g);
  fprintf(stderr, "%zu -> %u triangles, %u vertices (%u points welded from %u)\n", nf, oni / 3, onv, nc, nv);
  return 0;
}
