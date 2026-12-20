import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://nginx';
const HEADERS = { headers: { 'Content-Type': 'application/json' } };

export const options = {
  stages: [
  { duration: '20s', target: 30 },
  { duration: '40s', target: 80 },
  { duration: '20s', target: 150 },
  { duration: '20s', target: 0 },
],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed:   ['rate<0.01'],
  },
};

export default function () {
  const r = http.get(`${BASE}/api/divisions`);
  check(r, { 'GET 200': (x) => x.status === 200 });

 if (Math.random() < 0.1) {
    const payload = JSON.stringify({
      name: `Load User ${__VU}`,
      nim: `${Date.now()}${__VU}${__ITER}`,
      division_id: 1,
      portfolio_url: 'https://example.com/portfolio',
    });
    const w = http.post(`${BASE}/api/register`, payload, HEADERS);
    check(w, { 'POST 201': (x) => x.status === 201 });
  }
  sleep(0.1);
}