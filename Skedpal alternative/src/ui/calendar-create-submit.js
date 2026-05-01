import {
  sendExternalCreateRequest,
  sendExternalUpdateRequest
} from "./calendar-external-events.js";

export async function submitCreatePayload(runtime, payload) {
  const response = await sendExternalCreateRequest(runtime, payload);
  if (!response?.ok || !response?.event) {
    throw new Error(response?.error || "Calendar event creation failed.");
  }
  return response.event;
}

export async function submitUpdatePayload(runtime, payload) {
  const response = await sendExternalUpdateRequest(runtime, payload);
  if (!response?.ok) {
    throw new Error(response?.error || "Calendar event update failed.");
  }
  return response;
}
