// The phone's button presses on /api/* (#200039291 and after): each one must be JSON, is read by its wire.ts parser,
// is handed to the runner part that does the work, and comes back with an HTTP status that names the refusal.
// The token and Origin are already checked by the time a press arrives here (request-guards.ts).
import type http from "node:http";
import { LOCK_ERROR_STATUS, parseAcceptRequest, parseActionRequest, parseMacKeyRequest, parsePermissionAnswer, parseQuestionAnswer, parseRejectRequest, type ActionError, type ActionResponse } from "../src/monitor/wire.ts";
import { isJson, parseJson, readBody, sendJson } from "./request-guards.ts";
import type { RunnerServerOptions } from "./server.ts";

const REFUSAL_STATUS: Record<ActionError, number> = {
  "not-paired": 401,
  "bad-request": 400,
  "not-pending": 409,
  "already-ran": 409,
  busy: 409,
  "not-at-prompt": 409,
  "not-taken": 409,
  "not-allowed": 403,
  "not-supported-yet": 501,
  failed: 500,
  "review-changed": 409,
  "pr-changed": 409,
  "answered-at-mac": 409,
  "not-waiting": 409,
  "not-opened": 409,
  "status-unknown": 503,
  "no-tracker-key": 503,
  unreachable: 500,
  // The gateway's, never the runner's on the cable (#200040231); here so every refusal has its status.
  ...LOCK_ERROR_STATUS,
};

async function handlePress<T>(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  parse: (value: unknown) => T | null,
  run: (press: T) => ActionResponse | Promise<ActionResponse>,
) {
  if (!isJson(req)) return sendJson(res, 415, { ok: false, error: "bad-request" } satisfies ActionResponse);
  const press = parse(parseJson(await readBody(req)));
  if (!press) return sendJson(res, 400, { ok: false, error: "bad-request" } satisfies ActionResponse);
  const reply = await run(press);
  sendJson(res, reply.ok ? 200 : REFUSAL_STATUS[reply.error], reply);
}

type Handler<K extends keyof RunnerServerOptions> = (req: http.IncomingMessage, res: http.ServerResponse, work: RunnerServerOptions[K]) => Promise<void>;

export const handleAction: Handler<"runAction"> = (req, res, runAction) =>
  handlePress(req, res, parseActionRequest, (action) => runAction(action.id, action.reviewSha));

export const handlePermission: Handler<"answerPermission"> = (req, res, answerPermission) =>
  handlePress(req, res, parsePermissionAnswer, (answer) => answerPermission(answer.id, answer.decision));

export const handleQuestion: Handler<"answerQuestion"> = (req, res, answerQuestion) =>
  handlePress(req, res, parseQuestionAnswer, (pick) => answerQuestion(pick.id, pick.option));

export const handleAccept: Handler<"acceptStory"> = (req, res, acceptStory) =>
  handlePress(req, res, parseAcceptRequest, (accept) =>
    accept.report === undefined ? acceptStory(accept.product, accept.dev, accept.story) : acceptStory(accept.product, accept.dev, accept.story, accept.report),
  );

export const handleReject: Handler<"rejectStory"> = (req, res, rejectStory) =>
  handlePress(req, res, parseRejectRequest, (reject) => rejectStory(reject.product, reject.dev, reject.story));

export const handleMacKey: Handler<"bringForward"> = (req, res, bringForward) =>
  handlePress(req, res, parseMacKeyRequest, (press) => bringForward(press.key, press.gesture));
