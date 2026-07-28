# CMS — Модель данных и бизнес-правила

## ER-диаграмма

```mermaid
erDiagram
  users ||--o{ tasks : authors
  users ||--o{ comments : writes
  tasks ||--o{ comments : has
  tasks }o--o{ tags : tagged
  users ||--o{ audit_logs : performs

  users {
    uuid id PK
    string name
    string email UK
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
```

## Перечисления

| Сущность | Поле | Значения |
|----------|------|----------|
| User | role | `user`, `author`, `admin` |
| User | status | `active`, `blocked` |
| Task | status | `draft`, `published` |
| Comment | status | `visible`, `hidden` |

## Аутентификация

Заголовок `X-User-Id` — UUID существующего пользователя. Несуществующий или отсутствующий заголовок даёт `401 Unauthorized`. Пользователь с `status=blocked` получает `403 Forbidden`.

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

| Роль | UUID | Email |
|------|------|-------|
| admin | `00000000-0000-0000-0000-000000000001` | admin@cms.local |
| author | `00000000-0000-0000-0000-000000000002` | author@cms.local |
| user | `00000000-0000-0000-0000-000000000003` | user@cms.local |
