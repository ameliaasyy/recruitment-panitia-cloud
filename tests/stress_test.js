import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://nginx';
const HEADERS = { headers: { 'Content-Type': 'application/json' } };

export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '1m',  target: 150 },
    { duration: '30s', target: 300 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed:   ['rate<0.01'],
  },
};

export default function () {
  const r = http.get(`${BASE}/api/candidates`);
  check(r, { 'GET 200': (x) => x.status === 200 });

  if (Math.random() < 0.2) {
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