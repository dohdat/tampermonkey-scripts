export function buildSwitchControl(testId, checked = false) {
  const control = document.createElement("span");
  control.className = "settings-switch__control";
  control.setAttribute("data-test-skedpal", `${testId}-control`);

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.className = "settings-switch__input";
  input.setAttribute("role", "switch");
  input.setAttribute("data-test-skedpal", testId);

  const track = document.createElement("span");
  track.className = "settings-switch__track";
  track.setAttribute("aria-hidden", "true");
  track.setAttribute("data-test-skedpal", `${testId}-track`);

  const thumb = document.createElement("span");
  thumb.className = "settings-switch__thumb";
  thumb.setAttribute("data-test-skedpal", `${testId}-thumb`);
  track.appendChild(thumb);
  control.appendChild(input);
  control.appendChild(track);
  return { control, input };
}
