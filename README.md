# Pragati Test

## Run with Docker (recommended)
1. Install Docker Desktop and start it.
2. Optional: edit `.env` (passwords, port). Optional: put your logo files in frontend/public.
3. In this folder run:  docker compose up --build
   (first build takes several minutes; wait until the backend log says "Started App")
4. Open http://localhost:8081, choose the Admin tab, and sign in as admin with the ADMIN_EMAIL and ADMIN_PASSWORD from .env (defaults admin@pragati.test / Admin@12345).
Stop: docker compose down      Stop and erase all data: docker compose down -v

## Run without Docker
Needs JDK 17/21, Maven, Node LTS, MySQL 8. Put your MySQL password in backend/src/main/resources/application.properties,
then: cd backend && mvn spring-boot:run   and   cd frontend && npm install && npm run dev  (open http://localhost:5173)

## Deploy
Use the same docker-compose.yml on any server with Docker. Camera access needs HTTPS (localhost is exempt), so put a
domain with HTTPS (for example Caddy or nginx with Let's Encrypt) in front of port 8081.
