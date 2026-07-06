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

Используется заголовок `X-User-Id` с UUID существующего активного пользователя.

### Seed-пользователи

| Роль   | UUID                                   | Email             |
|--------|----------------------------------------|-------------------|
| admin  | `00000000-0000-0000-0000-000000000001` | admin@cms.local   |
| author | `00000000-0000-0000-0000-000000000002` | author@cms.local  |
| user   | `00000000-0000-0000-0000-000000000003` | user@cms.local    |

## Примеры curl

```bash
# Список задач (как user — только published)
curl -H "X-User-Id: 00000000-0000-0000-0000-000000000003" \
  "http://localhost:3000/tasks?page=1&limit=10"

# Создать задачу (author)
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -H "X-User-Id: 00000000-0000-0000-0000-000000000002" \
  -d '{"title":"New Task","content":"# Markdown content","status":"draft"}'

# Создать тег (admin)
curl -X POST http://localhost:3000/tags \
  -H "Content-Type: application/json" \
  -H "X-User-Id: 00000000-0000-0000-0000-000000000001" \
  -d '{"name":"typescript"}'

# Добавить комментарий
curl -X POST http://localhost:3000/tasks/<TASK_ID>/comments \
  -H "Content-Type: application/json" \
  -H "X-User-Id: 00000000-0000-0000-0000-000000000003" \
  -d '{"content":"Great article!"}'

# Audit logs (admin)
curl -H "X-User-Id: 00000000-0000-0000-0000-000000000001" \
  "http://localhost:3000/audit-logs"
```

## Переменные окружения

| Переменная         | Описание              | По умолчанию |
|--------------------|-----------------------|--------------|
| `NODE_ENV`         | Окружение             | development  |
| `PORT`             | Порт API              | 3000         |
| `DATABASE_HOST`    | Хост PostgreSQL       | localhost    |
| `DATABASE_PORT`    | Порт PostgreSQL       | 5432         |
| `DATABASE_USER`    | Пользователь БД       | cms          |
| `DATABASE_PASSWORD`| Пароль БД             | cms          |
| `DATABASE_NAME`    | Имя БД                | cms          |
| `CACHE_TTL`        | TTL кэша (секунды)    | 60           |

## Спецификация API

OpenAPI-контракт: [`spec/openapi.yaml`](spec/openapi.yaml)  
Модель данных и бизнес-правила: [`spec/entities.md`](spec/entities.md)

## Скрипты

```bash
npm run start:dev   # разработка с hot-reload
npm run build       # сборка
npm run start:prod  # продакшен
npm run lint        # ESLint
npm run format      # Prettier
npm run seed        # заполнение БД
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
