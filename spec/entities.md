# CMS — Модель данных и бизнес-правила

## ER-диаграмма

```mermaid
erDiagram
  users ||--o{ tasks : authors
  users ||--o{ comments : writes
  tasks ||--o{ comments : has
  tasks }o--o{ tags : tagged
  users ||--o{ audit_logs : performs
  users ||--o{ refresh_tokens : owns
  users ||--o{ password_reset_tokens : resets

  users {
    uuid id PK
    string name
    string email UK
    string passwordHash
    enum role
    enum status
    timestamp deletedAt
  }
  tasks {
    uuid id PK
    string title
    text content
    enum status
    uuid authorId FK
    timestamp deletedAt
  }
  tags {
    uuid id PK
    string name UK
    timestamp deletedAt
  }
  task_tags {
    uuid taskId FK
    uuid tagId FK
  }
  comments {
    uuid id PK
    text content
    enum status
    uuid taskId FK
    uuid userId FK
    timestamp deletedAt
  }
  audit_logs {
    uuid id PK
    string entityType
    uuid entityId
    string action
    jsonb changes
    uuid userId FK
    timestamp createdAt
  }
  refresh_tokens {
    uuid id PK
    uuid userId FK
    string tokenHash
    timestamp expiresAt
    timestamp createdAt
  }
  password_reset_tokens {
    uuid id PK
    uuid userId FK
    string tokenHash
    timestamp expiresAt
    timestamp usedAt
    timestamp createdAt
  }
```

## Перечисления

| Сущность | Поле | Значения |
|----------|------|----------|
| User | role | `user`, `author`, `admin` |
| User | status | `active`, `blocked` |
| Task | status | `draft`, `published` |
| Comment | status | `visible`, `hidden` |

## Аутентификация

Приватные маршруты используют `Authorization: Bearer <accessToken>`. Access JWT содержит `sub` и `role`. Refresh реализован через `POST /auth/refresh` без ротации, а пароль хранится как `argon2` hash. Пользователь с `status=blocked` не может войти и получает `403 Forbidden` на приватных маршрутах.

## Правила доступа

### Users
- **admin**: полный CRUD, может менять `role` и `status`
- **user/author**: чтение только своего профиля, обновление только `name`

### Tasks
- **user**: чтение только `published` задач
- **author**: CRUD только своих задач; чтение всех статусов (своих) и `published` (чужих)
- **admin**: полный CRUD всех задач

### Tags
- **admin**: полный CRUD

### Comments
- **user/author**: CRUD своих комментариев
- **author задачи / admin**: изменение `status` (visible/hidden)
- Публичный список: только `visible` (admin видит все)

### Audit logs
- **admin**: только чтение

## Фильтры задач

`GET /tasks?tag=&status=&author=&q=&page=&limit=`

| Параметр | Описание |
|----------|----------|
| tag | UUID тега |
| status | `draft` или `published` |
| author | UUID автора |
| q | Поиск по title и content (ILIKE) |
| page | Номер страницы (default: 1) |
| limit | Размер страницы (default: 20, max: 100) |

## Seed-пользователи

| Роль | UUID | Email | Пароль |
|------|------|-------|--------|
| admin | `00000000-0000-0000-0000-000000000001` | admin@cms.local | `Password123!` |
| author | `00000000-0000-0000-0000-000000000002` | author@cms.local | `Password123!` |
| user | `00000000-0000-0000-0000-000000000003` | user@cms.local | `Password123!` |
