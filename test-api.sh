#!/bin/bash
set -euo pipefail

BASE="http://localhost:3000"
SEED_PASSWORD="Password123!"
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
  local token="${3:-}"
  local body="${4:-}"
  local args=(-s -o "$RESP_FILE" -w "%{http_code}" -X "$method" "$BASE$url")
  if [ -n "$token" ]; then
    args+=(-H "Authorization: Bearer $token")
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
  local token="$3"
  local args=(-s -o "$RESP_FILE" -w "%{http_code}" -X "$method" "$BASE$url")
  args+=(-H "Authorization: Bearer $token" -H "Content-Type: application/json" --data-binary @"$BODY_FILE")
  curl "${args[@]}"
}

field() {
  python3 -c "import json; d=json.load(open('$RESP_FILE')); print(d$1)"
}

signin_json() {
  local email="$1"
  req POST /auth/signin "" "{\"email\":\"$email\",\"password\":\"$SEED_PASSWORD\"}" > /dev/null
}

echo "========================================"
echo " CMS API Integration Tests"
echo "========================================"

echo ""
echo "--- Auth bootstrap ---"
signin_json "admin@cms.local"
ADMIN_TOKEN=$(field "['accessToken']")
ADMIN_ID=$(field "['user']['id']")

signin_json "author@cms.local"
AUTHOR_TOKEN=$(field "['accessToken']")
AUTHOR_ID=$(field "['user']['id']")

signin_json "user@cms.local"
USER_TOKEN=$(field "['accessToken']")
USER_ID=$(field "['user']['id']")

echo ""
echo "--- Auth ---"
assert_status "No Bearer token" 401 "$(req GET /tasks)"
assert_status "Invalid Bearer token" 401 "$(req GET /tasks invalid-token)"
assert_status "Signup creates user" 201 "$(req POST /auth/signup "" "{\"name\":\"Signup User\",\"email\":\"signup$(date +%s)@example.com\",\"password\":\"Password123!\"}")"

# Use refresh token from bootstrap admin signin response — re-fetch once
signin_json "admin@cms.local"
ADMIN_TOKEN=$(field "['accessToken']")
REFRESH=$(field "['refreshToken']")
assert_status "Refresh access token" 200 "$(req POST /auth/refresh "" "{\"refreshToken\":\"$REFRESH\"}")"
ADMIN_TOKEN=$(field "['accessToken']")

assert_status "Forgot password" 200 "$(req POST /auth/forgot-password "" "{\"email\":\"user@cms.local\"}")"
# Token is emailed via Resend (or logged in dev without API key) — not returned in body
FORGOT_MSG=$(field "['message']")
if [ "$FORGOT_MSG" = "If the email exists, a reset token has been issued" ]; then
  echo "  PASS forgot-password returns generic message (no token leak)"
  PASS=$((PASS + 1))
else
  echo "  FAIL forgot-password unexpected body: $(cat "$RESP_FILE")"
  FAIL=$((FAIL + 1))
fi
assert_status "Reset password rejects invalid token" 401 "$(req POST /auth/reset-password "" "{\"token\":\"invalid-token\",\"newPassword\":\"Password123!\"}")"

echo ""
echo "--- Users ---"
assert_status "Admin list users" 200 "$(req GET "/users?page=1&limit=10" "$ADMIN_TOKEN")"
assert_status "User cannot list users" 403 "$(req GET /users "$USER_TOKEN")"
assert_status "User reads self" 200 "$(req GET "/users/$USER_ID" "$USER_TOKEN")"
assert_status "User cannot read other" 403 "$(req GET "/users/$ADMIN_ID" "$USER_TOKEN")"
assert_status "Admin reads any user" 200 "$(req GET "/users/$AUTHOR_ID" "$ADMIN_TOKEN")"

NEW_USER_EMAIL="testuser$(date +%s)@example.com"
write_json "{'name':'Test User','email':'$NEW_USER_EMAIL','password':'Password123!','role':'user'}"
assert_status "Admin creates user" 201 "$(req_body POST /users "$ADMIN_TOKEN")"
NEW_USER_ID=$(field "['id']")
assert_status "User updates own name" 200 "$(req PATCH "/users/$USER_ID" "$USER_TOKEN" '{"name":"Regular User Updated"}')"
assert_status "User cannot change role" 403 "$(req PATCH "/users/$USER_ID" "$USER_TOKEN" '{"role":"admin"}')"
assert_status "Admin updates user role" 200 "$(req PATCH "/users/$NEW_USER_ID" "$ADMIN_TOKEN" '{"role":"author"}')"

echo ""
echo "--- Tags ---"
assert_status "User cannot list tags" 403 "$(req GET /tags "$USER_TOKEN")"
assert_status "Admin list tags" 200 "$(req GET "/tags?page=1&limit=10" "$ADMIN_TOKEN")"
TAG_NAME_CREATE="api-test-tag-$RANDOM"
write_json "{'name':'$TAG_NAME_CREATE'}"
assert_status "Admin creates tag" 201 "$(req_body POST /tags "$ADMIN_TOKEN")"
NEW_TAG_ID=$(field "['id']")
TAG_NAME="api-test-tag-updated-$RANDOM"
write_json "{'name':'$TAG_NAME'}"
assert_status "Admin gets tag" 200 "$(req GET "/tags/$NEW_TAG_ID" "$ADMIN_TOKEN")"
assert_status "Admin updates tag" 200 "$(req_body PATCH "/tags/$NEW_TAG_ID" "$ADMIN_TOKEN")"

echo ""
echo "--- Tasks ---"
assert_status "User lists published tasks" 200 "$(req GET "/tasks?page=1&limit=10" "$USER_TOKEN")"
EXISTING_TASK_ID=$(field "['data'][0]['id']")
assert_status "User gets published task" 200 "$(req GET "/tasks/$EXISTING_TASK_ID" "$USER_TOKEN")"
assert_status "User cannot create task" 403 "$(req POST /tasks "$USER_TOKEN" '{"title":"X","content":"Y"}')"
assert_status "Author creates draft task" 201 "$(req POST /tasks "$AUTHOR_TOKEN" '{"title":"Draft Task","content":"# Draft","status":"draft"}')"
DRAFT_TASK_ID=$(field "['id']")
assert_status "User cannot see draft task" 403 "$(req GET "/tasks/$DRAFT_TASK_ID" "$USER_TOKEN")"
assert_status "Author sees own draft" 200 "$(req GET "/tasks/$DRAFT_TASK_ID" "$AUTHOR_TOKEN")"
assert_status "Author updates own task" 200 "$(req PATCH "/tasks/$DRAFT_TASK_ID" "$AUTHOR_TOKEN" '{"status":"published"}')"
assert_status "Filter by status" 200 "$(req GET "/tasks?status=published" "$ADMIN_TOKEN")"
assert_status "Search by q" 200 "$(req GET "/tasks?q=Welcome" "$USER_TOKEN")"
assert_status "Filter by author" 200 "$(req GET "/tasks?author=$AUTHOR_ID" "$ADMIN_TOKEN")"
write_json "{'tagIds':['$NEW_TAG_ID']}"
assert_status "Author attaches tag" 200 "$(req_body POST "/tasks/$DRAFT_TASK_ID/tags" "$AUTHOR_TOKEN")"
assert_status "Filter by tag" 200 "$(req GET "/tasks?tag=$NEW_TAG_ID" "$ADMIN_TOKEN")"
assert_status "Author detaches tag" 200 "$(req DELETE "/tasks/$DRAFT_TASK_ID/tags/$NEW_TAG_ID" "$AUTHOR_TOKEN")"

echo ""
echo "--- Comments ---"
assert_status "User lists comments" 200 "$(req GET "/tasks/$EXISTING_TASK_ID/comments" "$USER_TOKEN")"
assert_status "User creates comment" 201 "$(req POST "/tasks/$EXISTING_TASK_ID/comments" "$USER_TOKEN" '{"content":"API test comment"}')"
COMMENT_ID=$(field "['id']")
assert_status "User updates own comment" 200 "$(req PATCH "/comments/$COMMENT_ID" "$USER_TOKEN" '{"content":"Updated comment"}')"
assert_status "Author hides comment" 200 "$(req PATCH "/comments/$COMMENT_ID/status" "$AUTHOR_TOKEN" '{"status":"hidden"}')"
assert_status "User list after hide" 200 "$(req GET "/tasks/$EXISTING_TASK_ID/comments" "$USER_TOKEN")"
HIDDEN_COUNT=$(python3 -c "import json; d=json.load(open('$RESP_FILE')); print(len(d))")
if [ "$HIDDEN_COUNT" = "0" ]; then
  echo "  PASS hidden comment not in public list"
  PASS=$((PASS + 1))
else
  echo "  FAIL hidden comment still visible to user (count=$HIDDEN_COUNT)"
  FAIL=$((FAIL + 1))
fi
assert_status "Admin sees comments" 200 "$(req GET "/tasks/$EXISTING_TASK_ID/comments" "$ADMIN_TOKEN")"
ADMIN_COMMENT_COUNT=$(python3 -c "import json; d=json.load(open('$RESP_FILE')); print(len(d))")
if [ "$ADMIN_COMMENT_COUNT" -ge 1 ]; then
  echo "  PASS admin sees hidden comments"
  PASS=$((PASS + 1))
else
  echo "  FAIL admin cannot see hidden comments"
  FAIL=$((FAIL + 1))
fi
assert_status "Admin shows comment again" 200 "$(req PATCH "/comments/$COMMENT_ID/status" "$ADMIN_TOKEN" '{"status":"visible"}')"

echo ""
echo "--- Audit ---"
assert_status "User cannot read audit" 403 "$(req GET /audit-logs "$USER_TOKEN")"
assert_status "Admin reads audit logs" 200 "$(req GET "/audit-logs?page=1&limit=20" "$ADMIN_TOKEN")"

echo ""
echo "--- Validation ---"
assert_status "Invalid email rejected" 400 "$(req POST /users "$ADMIN_TOKEN" '{"name":"Bad","email":"not-email","password":"Password123!","role":"user"}')"
assert_status "Unknown field rejected" 400 "$(req POST /tasks "$AUTHOR_TOKEN" '{"title":"T","content":"C","extra":"x"}')"

echo ""
echo "--- Soft delete ---"
assert_status "Admin soft-deletes tag" 204 "$(req DELETE "/tags/$NEW_TAG_ID" "$ADMIN_TOKEN")"
assert_status "Deleted tag not found" 404 "$(req GET "/tags/$NEW_TAG_ID" "$ADMIN_TOKEN")"
assert_status "Author soft-deletes own task" 204 "$(req DELETE "/tasks/$DRAFT_TASK_ID" "$AUTHOR_TOKEN")"
assert_status "Deleted task not found" 404 "$(req GET "/tasks/$DRAFT_TASK_ID" "$AUTHOR_TOKEN")"
assert_status "User deletes own comment" 204 "$(req DELETE "/comments/$COMMENT_ID" "$USER_TOKEN")"
assert_status "Admin soft-deletes test user" 204 "$(req DELETE "/users/$NEW_USER_ID" "$ADMIN_TOKEN")"

req PATCH "/users/$USER_ID" "$USER_TOKEN" '{"name":"Regular User"}' > /dev/null

echo ""
echo "========================================"
echo " Results: $PASS passed, $FAIL failed"
echo "========================================"

[ "$FAIL" -eq 0 ]
