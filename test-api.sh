#!/bin/bash
set -euo pipefail

BASE="http://localhost:3000"
ADMIN="00000000-0000-0000-0000-000000000001"
AUTHOR="00000000-0000-0000-0000-000000000002"
USER="00000000-0000-0000-0000-000000000003"
BODY_FILE="/tmp/api_body.json"
RESP_FILE="/tmp/api_resp.json"

PASS=0
FAIL=0

assert_status() {
  local name="$1"
  local expected="$2"
  local actual="$3"
  if [ "$actual" = "$expected" ]; then
    echo "  PASS [$actual] $name"
    PASS=$((PASS + 1))
  else
    echo "  FAIL [expected $expected, got $actual] $name"
    if [ -f "$RESP_FILE" ]; then
      echo "       Response: $(cat "$RESP_FILE")"
    fi
    FAIL=$((FAIL + 1))
  fi
}

req() {
  local method="$1"
  local url="$2"
  local uid="${3:-}"
  local body="${4:-}"
  local args=(-s -o "$RESP_FILE" -w "%{http_code}" -X "$method" "$BASE$url")
  if [ -n "$uid" ]; then
    args+=(-H "X-User-Id: $uid")
  fi
  if [ -n "$body" ]; then
    printf '%s' "$body" > "$BODY_FILE"
    args+=(-H "Content-Type: application/json" --data-binary @"$BODY_FILE")
  fi
  curl "${args[@]}"
}

write_json() {
  python3 -c "import json; json.dump($1, open('$BODY_FILE','w'))"
}

req_body() {
  local method="$1"
  local url="$2"
  local uid="$3"
  local args=(-s -o "$RESP_FILE" -w "%{http_code}" -X "$method" "$BASE$url")
  args+=(-H "X-User-Id: $uid" -H "Content-Type: application/json" --data-binary @"$BODY_FILE")
  curl "${args[@]}"
}

field() {
  python3 -c "import json; d=json.load(open('$RESP_FILE')); print(d$1)"
}

echo "========================================"
echo " CMS API Integration Tests"
echo "========================================"

echo ""
echo "--- Auth ---"
assert_status "No X-User-Id header" 401 "$(req GET /tasks)"
assert_status "Invalid user id" 404 "$(req GET /tasks 00000000-0000-0000-0000-000000000099)"

echo ""
echo "--- Users ---"
assert_status "Admin list users" 200 "$(req GET "/users?page=1&limit=10" "$ADMIN")"
assert_status "User cannot list users" 403 "$(req GET /users "$USER")"
assert_status "User reads self" 200 "$(req GET "/users/$USER" "$USER")"
assert_status "User cannot read other" 403 "$(req GET "/users/$ADMIN" "$USER")"
assert_status "Admin reads any user" 200 "$(req GET "/users/$AUTHOR" "$ADMIN")"

NEW_USER_EMAIL="testuser$(date +%s)@example.com"
write_json "{'name':'Test User','email':'$NEW_USER_EMAIL','role':'user'}"
assert_status "Admin creates user" 201 "$(req_body POST /users "$ADMIN")"
NEW_USER_ID=$(field "['id']")
assert_status "User updates own name" 200 "$(req PATCH "/users/$USER" "$USER" '{"name":"Regular User Updated"}')"
assert_status "User cannot change role" 403 "$(req PATCH "/users/$USER" "$USER" '{"role":"admin"}')"
assert_status "Admin updates user role" 200 "$(req PATCH "/users/$NEW_USER_ID" "$ADMIN" '{"role":"author"}')"

echo ""
echo "--- Tags ---"
assert_status "User cannot list tags" 403 "$(req GET /tags "$USER")"
assert_status "Admin list tags" 200 "$(req GET "/tags?page=1&limit=10" "$ADMIN")"
TAG_NAME_CREATE="api-test-tag-$RANDOM"
write_json "{'name':'$TAG_NAME_CREATE'}"
assert_status "Admin creates tag" 201 "$(req_body POST /tags "$ADMIN")"
NEW_TAG_ID=$(field "['id']")
TAG_NAME="api-test-tag-updated-$RANDOM"
write_json "{'name':'$TAG_NAME'}"
assert_status "Admin gets tag" 200 "$(req GET "/tags/$NEW_TAG_ID" "$ADMIN")"
assert_status "Admin updates tag" 200 "$(req_body PATCH "/tags/$NEW_TAG_ID" "$ADMIN")"

echo ""
echo "--- Tasks ---"
assert_status "User lists published tasks" 200 "$(req GET "/tasks?page=1&limit=10" "$USER")"
EXISTING_TASK_ID=$(field "['data'][0]['id']")
assert_status "User gets published task" 200 "$(req GET "/tasks/$EXISTING_TASK_ID" "$USER")"
assert_status "User cannot create task" 403 "$(req POST /tasks "$USER" '{"title":"X","content":"Y"}')"
assert_status "Author creates draft task" 201 "$(req POST /tasks "$AUTHOR" '{"title":"Draft Task","content":"# Draft","status":"draft"}')"
DRAFT_TASK_ID=$(field "['id']")
assert_status "User cannot see draft task" 403 "$(req GET "/tasks/$DRAFT_TASK_ID" "$USER")"
assert_status "Author sees own draft" 200 "$(req GET "/tasks/$DRAFT_TASK_ID" "$AUTHOR")"
assert_status "Author updates own task" 200 "$(req PATCH "/tasks/$DRAFT_TASK_ID" "$AUTHOR" '{"status":"published"}')"
assert_status "Filter by status" 200 "$(req GET "/tasks?status=published" "$ADMIN")"
assert_status "Search by q" 200 "$(req GET "/tasks?q=Welcome" "$USER")"
assert_status "Filter by author" 200 "$(req GET "/tasks?author=$AUTHOR" "$ADMIN")"
write_json "{'tagIds':['$NEW_TAG_ID']}"
assert_status "Author attaches tag" 200 "$(req_body POST "/tasks/$DRAFT_TASK_ID/tags" "$AUTHOR")"
assert_status "Filter by tag" 200 "$(req GET "/tasks?tag=$NEW_TAG_ID" "$ADMIN")"
assert_status "Author detaches tag" 200 "$(req DELETE "/tasks/$DRAFT_TASK_ID/tags/$NEW_TAG_ID" "$AUTHOR")"

echo ""
echo "--- Comments ---"
assert_status "User lists comments" 200 "$(req GET "/tasks/$EXISTING_TASK_ID/comments" "$USER")"
assert_status "User creates comment" 201 "$(req POST "/tasks/$EXISTING_TASK_ID/comments" "$USER" '{"content":"API test comment"}')"
COMMENT_ID=$(field "['id']")
assert_status "User updates own comment" 200 "$(req PATCH "/comments/$COMMENT_ID" "$USER" '{"content":"Updated comment"}')"
assert_status "Author hides comment" 200 "$(req PATCH "/comments/$COMMENT_ID/status" "$AUTHOR" '{"status":"hidden"}')"
assert_status "User list after hide" 200 "$(req GET "/tasks/$EXISTING_TASK_ID/comments" "$USER")"
HIDDEN_COUNT=$(python3 -c "import json; d=json.load(open('$RESP_FILE')); print(len(d))")
if [ "$HIDDEN_COUNT" = "0" ]; then
  echo "  PASS hidden comment not in public list"
  PASS=$((PASS + 1))
else
  echo "  FAIL hidden comment still visible to user (count=$HIDDEN_COUNT)"
  FAIL=$((FAIL + 1))
fi
assert_status "Admin sees comments" 200 "$(req GET "/tasks/$EXISTING_TASK_ID/comments" "$ADMIN")"
ADMIN_COMMENT_COUNT=$(python3 -c "import json; d=json.load(open('$RESP_FILE')); print(len(d))")
if [ "$ADMIN_COMMENT_COUNT" -ge 1 ]; then
  echo "  PASS admin sees hidden comments"
  PASS=$((PASS + 1))
else
  echo "  FAIL admin cannot see hidden comments"
  FAIL=$((FAIL + 1))
fi
assert_status "Admin shows comment again" 200 "$(req PATCH "/comments/$COMMENT_ID/status" "$ADMIN" '{"status":"visible"}')"

echo ""
echo "--- Audit ---"
assert_status "User cannot read audit" 403 "$(req GET /audit-logs "$USER")"
assert_status "Admin reads audit logs" 200 "$(req GET "/audit-logs?page=1&limit=20" "$ADMIN")"

echo ""
echo "--- Validation ---"
assert_status "Invalid email rejected" 400 "$(req POST /users "$ADMIN" '{"name":"Bad","email":"not-email","role":"user"}')"
assert_status "Unknown field rejected" 400 "$(req POST /tasks "$AUTHOR" '{"title":"T","content":"C","extra":"x"}')"

echo ""
echo "--- Soft delete ---"
assert_status "Admin soft-deletes tag" 204 "$(req DELETE "/tags/$NEW_TAG_ID" "$ADMIN")"
assert_status "Deleted tag not found" 404 "$(req GET "/tags/$NEW_TAG_ID" "$ADMIN")"
assert_status "Author soft-deletes own task" 204 "$(req DELETE "/tasks/$DRAFT_TASK_ID" "$AUTHOR")"
assert_status "Deleted task not found" 404 "$(req GET "/tasks/$DRAFT_TASK_ID" "$AUTHOR")"
assert_status "User deletes own comment" 204 "$(req DELETE "/comments/$COMMENT_ID" "$USER")"
assert_status "Admin soft-deletes test user" 204 "$(req DELETE "/users/$NEW_USER_ID" "$ADMIN")"

req PATCH "/users/$USER" "$USER" '{"name":"Regular User"}' > /dev/null

echo ""
echo "========================================"
echo " Results: $PASS passed, $FAIL failed"
echo "========================================"

[ "$FAIL" -eq 0 ]
