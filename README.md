# CMS REST API

Продакшен-ориентированное REST API для CMS на **NestJS + TypeORM + PostgreSQL**.

## Возможности

- CRUD: пользователи, задачи, теги, комментарии
- RBAC: роли `user`, `author`, `admin`
- Фильтры и пагинация для задач (`tag`, `status`, `author`, `q`, `page`, `limit`)
- Глобальная валидация и единый формат ошибок
- Swagger UI
- Soft-delete сущностей
- Audit log (история изменений)
- Кэширование GET-запросов списков задач и тегов

## Требования

- Node.js 20+
- Docker и Docker Compose
- npm

## Быстрый старт

```bash
# 1. Скопировать переменные окружения
cp .env.example .env

# 2. Запустить PostgreSQL
docker compose up -d

# 3. Установить зависимости
npm install

# 4. Заполнить БД тестовыми данными
npm run seed

# 5. Запустить приложение
npm run start:dev
```

Приложение: http://localhost:3000  
Swagger: http://localhost:3000/api/docs

## Аутентификация

Используется JWT Bearer access token. Получить его можно через `POST /auth/signin`. Заблокированный пользователь (`status=blocked`) не может войти и не допускается в приватные роуты.

### Seed-пользователи

| Роль   | UUID                                   | Email             | Пароль |
|--------|----------------------------------------|-------------------|--------|
| admin  | `00000000-0000-0000-0000-000000000001` | admin@cms.local   | `Password123!` |
| author | `00000000-0000-0000-0000-000000000002` | author@cms.local  | `Password123!` |
| user   | `00000000-0000-0000-0000-000000000003` | user@cms.local    | `Password123!` |

## Примеры curl

```bash
# Получить access/refresh токены
curl -X POST http://localhost:3000/auth/signin   -H "Content-Type: application/json"   -d '{"email":"admin@cms.local","password":"Password123!"}'

# Сохранить access token
ACCESS_TOKEN=<JWT_ACCESS_TOKEN>

# Список задач
curl -H "Authorization: Bearer $ACCESS_TOKEN"   "http://localhost:3000/tasks?page=1&limit=10"

# Обновить access token по refresh token
curl -X POST http://localhost:3000/auth/refresh   -H "Content-Type: application/json"   -d '{"refreshToken":"<JWT_REFRESH_TOKEN>"}'

# Создать задачу (author)
curl -X POST http://localhost:3000/tasks   -H "Content-Type: application/json"   -H "Authorization: Bearer $ACCESS_TOKEN"   -d '{"title":"New Task","content":"# Markdown content","status":"draft"}'
```

## Переменные окружения

| Переменная         | Описание              | По умолчанию |
|--------------------|-----------------------|--------------|
| `NODE_ENV`         | Окружение             | development  |
| `PORT`             | Порт API              | 3000         |
| `DATABASE_HOST`    | Хост PostgreSQL       | localhost    |
| `DATABASE_PORT`    | Порт PostgreSQL       | 5433         |
| `DATABASE_USER`    | Пользователь БД       | cms          |
| `DATABASE_PASSWORD`| Пароль БД             | cms          |
| `DATABASE_NAME`    | Имя БД                | cms          |
| `CACHE_TTL`        | TTL кэша (секунды)    | 60           |
| `JWT_SECRET`       | Секрет access JWT     | `dev-jwt-secret-change-me` |
| `JWT_ACCESS_EXPIRES` | TTL access токена   | `15m`        |
| `JWT_REFRESH_SECRET` | Секрет refresh JWT  | `dev-jwt-refresh-secret-change-me` |
| `JWT_REFRESH_EXPIRES` | TTL refresh токена | `7d`         |
| `PASSWORD_RESET_EXPIRES` | TTL reset-токена | `1h`         |
| `CORS_ORIGIN`      | Разрешённый origin CORS | `http://localhost:3000` |
| `APP_URL`          | Базовый URL для reset-ссылок | `http://localhost:3000` |
| `RESEND_API_KEY`   | API key Resend (обязателен в production) | — |
| `EMAIL_FROM`       | From для писем Resend | `CMS <onboarding@resend.dev>` |

## Спецификация API

OpenAPI-контракт: [`spec/openapi.yaml`](spec/openapi.yaml)  
Модель данных и бизнес-правила: [`spec/entities.md`](spec/entities.md)

## E2E-тесты

Для e2e нужен запущенный **Docker** (Testcontainers поднимает Postgres в контейнере сам; `docker compose` для тестов не обязателен).

```bash
npm run test:e2e
```

Suite покрывает CRUD задач (`POST` / `GET` list+by id / `PATCH` / `DELETE` → 404), валидацию `400`, отсутствие сущности `404` и пагинацию/`meta`. Данные контентных таблиц очищаются между кейсами.

## Скрипты

```bash
npm run start:dev   # разработка с hot-reload
npm run build       # сборка
npm run start:prod  # продакшен
npm run lint        # ESLint
npm run format      # Prettier
npm run seed        # заполнение БД
npm run test:e2e    # e2e (нужен Docker)
```

## Архитектура

```
src/
  common/       # guards, filters, interceptors, dto
  config/       # конфигурация БД и кэша
  modules/
    users/      # CRUD пользователей
    tasks/      # CRUD задач + фильтры
    tags/       # CRUD тегов (admin)
    comments/   # комментарии к задачам
    audit/      # история изменений
  database/
    seeds/      # начальные данные
```

## Роли и доступ

| Ресурс    | user              | author                    | admin              |
|-----------|-------------------|---------------------------|--------------------|
| Users     | read/update self  | read/update self          | full CRUD          |
| Tasks     | read published    | own CRUD + read published | full CRUD          |
| Tags      | —                 | —                         | full CRUD          |
| Comments  | own CRUD          | own CRUD + hide on tasks  | full + hide/show   |
| Audit     | —                 | —                         | read               |
