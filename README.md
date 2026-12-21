# Rekrutmen & Seleksi Panitia Kampus

Tugas Besar (UAS) Cloud Computing, Topik 9: Rekrutmen & Seleksi Panitia Kampus.

Aplikasi web untuk pendaftaran dan seleksi panitia kampus. Kandidat mendaftar ke sebuah divisi, panitia memberi skor, dan status ditentukan otomatis (skor >= 70 = Lulus, skor < 70 = Tidak Lulus). Sistem dijalankan dengan beberapa replika backend di belakang load balancer, diuji beban dengan k6, dan di-deploy otomatis lewat Jenkins.

**Repo:** https://github.com/ameliaasyy/recruitment-panitia-cloud

## Stack

| Komponen | Teknologi |
|---|---|
| Frontend | HTML, CSS, JavaScript (disajikan oleh Nginx) |
| Backend | Flask + Gunicorn (dapat di-scale ke N replika) |
| Database | SQLite (satu file di named volume Docker) |
| Load balancer | Nginx (round robin) |
| Orkestrasi | Docker Compose |
| Load test | k6 |
| CI/CD | Jenkins + GitHub Webhook (Cloudflare Tunnel) |

## Anggota & Pembagian Peran

| Nama | NIM | Peran |
|---|---|---|
| Putri Amelia | 101012330301 | C: Load test k6, CI/CD Jenkins, dokumentasi |
| Rivanda Abdillah | 101012330350 | A: Backend (API, database, workflow seleksi) |
| Faiz Fajri Kacaribu | 101012300318 | B: Frontend dan infrastruktur (Nginx, Docker Compose) |

## Arsitektur

```mermaid
flowchart LR
    U[Browser] -->|HTTP :8081| N[Nginx<br/>load balancer + frontend]
    N -->|round robin| B1[Backend 1<br/>Flask + Gunicorn]
    N -->|round robin| B2[Backend 2<br/>Flask + Gunicorn]
    N -->|round robin| B3[Backend N<br/>Flask + Gunicorn]
    B1 --> V[(Named volume<br/>event-recruitment-data<br/>SQLite)]
    B2 --> V
    B3 --> V
```

Browser hanya berhubungan dengan Nginx di port 8081. Nginx menyajikan file frontend dan meneruskan request `/api/*` ke replika backend secara round robin. Semua replika memakai satu database SQLite yang tersimpan di named volume, sehingga data tetap ada walaupun kontainer backend dihapus.

## Cara Menjalankan

Prasyarat: Docker Desktop (Engine running).

```powershell
git clone https://github.com/ameliaasyy/recruitment-panitia-cloud.git
cd recruitment-panitia-cloud
docker compose up -d --build --scale backend=2
Start-Sleep -Seconds 15
docker compose restart nginx
docker compose ps
```

Buka http://localhost:8081. Cek kesehatan: `curl.exe http://localhost:8081/health`.

Catatan:

- Nginx perlu di-restart setelah jumlah replika berubah agar daftar upstream diperbarui.
- Jangan memakai `docker compose down -v` kecuali ingin menghapus seluruh data (opsi `-v` menghapus volume).
- Untuk mematikan tanpa menghapus data: `docker compose down`.

## Daftar Endpoint API

> Bagian ini diisi oleh Peran A. Lengkapi tabel berikut dari hasil `curl.exe`.

| Method | Endpoint | Fungsi | Contoh request | Contoh respons |
|---|---|---|---|---|
| GET | `/health` | Cek kesehatan layanan | - | `{"status":"healthy"}` |
| GET | `/api/divisions` | Daftar divisi | - | [ISI] |
| POST | `/api/register` | Mendaftarkan kandidat | [ISI] | [ISI] |
| GET | `/api/candidates` | Daftar kandidat | - | [ISI] |
| [ISI] | [ISI] | Beri skor kandidat | [ISI] | [ISI] |
| [ISI] | [ISI] | Hapus kandidat | - | [ISI] |

Aturan workflow: skor >= 70 menjadi **Lulus**, skor < 70 menjadi **Tidak Lulus**. NIM wajib berupa angka.

## Arsitektur Jaringan & Volume

> Bagian ini diisi oleh Peran B.

- **Network `app-net`:** semua layanan berada di satu network Docker. Nginx memanggil backend lewat nama layanan, dan k6 memakai network yang sama saat uji beban.
- **Backend memakai `expose`, bukan `ports`:** backend tidak dibuka ke host, hanya Nginx yang membuka port 8081. Ini memungkinkan `--scale backend=N` tanpa bentrok port.
- **Named volume `event-recruitment-data`:** menyimpan file SQLite di luar kontainer sehingga data bertahan saat kontainer dihapus atau dibuat ulang (data immunity).
- **Load balancing:** upstream Nginx memakai `zone backend_pool 64k;` agar pembagian round robin merata. Setiap respons membawa header `X-Handled-By` berisi ID kontainer yang melayani.

Bukti round robin:

```powershell
1..10 | ForEach-Object { curl.exe -si http://localhost:8081/api/divisions | Select-String -Pattern "x-handled-by" }
```

## Benchmark k6

Skrip: `tests/stress_test.js`

- Tahapan beban: 30, 80, lalu 150 VU, lalu turun ke 0 (total sekitar 100 detik)
- Komposisi: 90% `GET /api/divisions`, 10% `POST /api/register`
- Threshold: p(95) < 300 ms dan error rate < 1%
- Data direset (`docker compose down -v`) sebelum setiap tes

| Replika | Throughput (RPS) | p(95) latency | Error rate | Threshold |
|---|---|---|---|---|
| 1 | 364,7 | 233,56 ms | 0,00% | Lolos |
| 2 | 510,1 | 133,52 ms | 0,00% | Lolos |
| 3 | 573,4 | 86,43 ms | 0,00% | Lolos |

**Analisis.** Penambahan replika menaikkan throughput dari 364,7 menjadi 573,4 req/s (naik sekitar 57%) dan menurunkan p(95) dari 233,56 ms menjadi 86,43 ms (turun sekitar 63%), dengan error rate 0% pada semua skenario. Kenaikan tidak linear: dari 2 ke 3 replika throughput hanya naik sekitar 12%. Penyebabnya, k6, Nginx, dan seluruh replika backend berbagi CPU laptop yang sama, dan SQLite adalah satu file sehingga operasi tulis (`POST /api/register`) tetap antre pada satu lock. Penurunan latensi tetap signifikan karena antrean request terbagi ke lebih banyak worker.

**Temuan awal.** Skenario pertama memakai `GET /api/candidates` tanpa pagination. Endpoint itu mengembalikan seluruh tabel sehingga satu tes mengirim data berukuran gigabyte (sekitar 2 GB) dan p(95) berada di atas 1 detik. Skenario kemudian diganti ke endpoint yang lebih ringan. Ini menunjukkan bahwa endpoint tanpa limit menjadi bottleneck, dan pagination menjadi perbaikan yang disarankan.

Cara menjalankan (ganti `N` dengan jumlah replika):

```powershell
docker compose down -v
docker compose up -d --scale backend=N
Start-Sleep -Seconds 15
docker compose restart nginx
docker compose ps
docker run --rm -i --network app-net -e BASE_URL=http://nginx -v ${PWD}/tests:/tests grafana/k6 run /tests/stress_test.js --summary-export=/tests/result_N.json
```

<img width="825" height="432" alt="image" src="https://github.com/user-attachments/assets/bc43ac6b-a65e-4222-b467-d3e2e4f699da" />


## CI/CD Jenkins

Jenkins terpasang di Ubuntu (WSL2). Akses ke GitHub memakai Personal Access Token yang disimpan di Jenkins Credentials (`github-pat`).

**Job:** `recruitment-pipeline` (Pipeline script from SCM, Git, branch `*/main`, Script Path `Jenkinsfile`, trigger *GitHub hook trigger for GITScm polling*).

**Stage di `Jenkinsfile`:**

1. **Checkout SCM:** mengambil kode terbaru dari `main`.
2. **Syntax & Integrity Test:** memeriksa sintaks dan integritas kode.
3. **Build & Scale Deploy:** `docker compose up -d --build --scale backend=2`.
4. **Health Check Verification:** memanggil `http://localhost:8081/health` dan memastikan status `healthy`.

**Webhook:** GitHub Webhook dengan Payload URL `https://<URL-TUNNEL>.trycloudflare.com/github-webhook/`, content type `application/json`, event push. Karena Jenkins berjalan di laptop, Cloudflare Tunnel dipakai agar GitHub dapat menjangkau Jenkins:

```bash
cloudflared tunnel --url http://localhost:8080
```

Setiap push atau merge ke `main` memicu build otomatis (di Jenkins tertulis "Started by GitHub push"). URL tunnel berubah setiap tunnel dijalankan ulang, sehingga Payload URL webhook harus diperbarui.

<img width="554" height="406" alt="image" src="https://github.com/user-attachments/assets/dcc1eb38-b476-466d-b6eb-785f08226765" />


## Skenario Demo

1. CRUD dan workflow skor (Peran A)
2. Load balancing dengan `X-Handled-By` (Peran B)
3. Load test k6 1 vs 2 vs 3 replika (Peran C)
4. Data immunity: hapus kontainer backend, bangun ulang, data tetap ada (Peran A)
5. Build Jenkins otomatis ter-trigger setelah push ke `main` (Peran C)

## Struktur Repo

```
.
├── backend/          # Flask app, Dockerfile, requirements.txt
├── frontend/         # index.html, app.js, style.css
├── nginx/            # nginx.conf (load balancer)
├── tests/            # stress_test.js (k6)
├── docker-compose.yml
├── Jenkinsfile
└── README.md
```
