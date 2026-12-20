# Rekrutmen & Seleksi Panitia Kampus

Tugas Besar Cloud Computing, topik 9: Rekrutmen & Seleksi Panitia Kampus.
Stack: Flask + SQLite (backend), Nginx (load balancer + frontend), Docker Compose, k6, Jenkins.

## Anggota & Pembagian Peran

| Nama | NIM | Peran |
|---|---|---|
| Putri Amelia | 101012339391 | C: k6, Jenkins, dokumentasi |
| Rivanda Abdillah | 101012330350 | A: Backend |
| Faiz Fajri Kacaribu | 101012300318 | B: Frontend + Infra |

## Cara Menjalankan

    docker compose up -d --build --scale backend=2
    docker compose restart nginx

Buka http://localhost:8081. Jangan memakai `docker compose down -v` kecuali ingin menghapus data.

## Daftar Endpoint API
[Bagian A]

## Arsitektur Jaringan & Volume
[Bagian B]

## Benchmark k6

Skrip: `tests/stress_test.js` (stages 30, 80, 150 VU, 100 detik, 90% GET /api/divisions, 10% POST /api/register). Data direset (`docker compose down -v`) sebelum tiap tes.

| Replika | Throughput (RPS) | p(95) latency | Error rate | Threshold |
|---|---|---|---|---|
| 1 | 364,7 | 233,56 ms | 0,00% | Lolos |
| 2 | 510,1 | 133,52 ms | 0,00% | Lolos |
| 3 | 573,4 | 86,43 ms | 0,00% | Lolos |

**Analisis.** Penambahan replika menaikkan throughput dari 364,7 ke 573,4 req/s dan menurunkan p(95) dari 233,56 ms ke 86,43 ms, dengan error 0%. Kenaikan tidak linear (2 ke 3 replika sekitar 12%) karena k6, Nginx, dan semua backend berbagi CPU laptop yang sama, dan SQLite satu file membuat operasi tulis antre pada satu lock. Skenario awal yang memakai `GET /api/candidates` tanpa pagination menghasilkan respons berukuran GB dan p(95) di atas 1 detik, sehingga endpoint tanpa limit terbukti menjadi bottleneck.

Cara menjalankan:

    docker compose up -d --scale backend=N
    docker compose restart nginx
    docker run --rm -i --network app-net -e BASE_URL=http://nginx -v ${PWD}/tests:/tests grafana/k6 run /tests/stress_test.js

## CI/CD Jenkins

Jenkins terpasang di Ubuntu (WSL2), akses GitHub memakai PAT yang disimpan di Jenkins Credentials. Job `recruitment-pipeline` (Pipeline script from SCM, branch `*/main`) membaca `Jenkinsfile` dengan stage: Checkout SCM, Syntax & Integrity Test, Build & Scale Deploy (`--scale backend=2`), Health Check Verification. Webhook GitHub (`/github-webhook/`, event push) dihubungkan lewat Cloudflare Tunnel sehingga setiap push ke `main` memicu build otomatis.

[tempel screenshot build #3 dan Pipeline Overview]# recruitment-panitia-cloud
