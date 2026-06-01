const loginForm = document.getElementById("loginForm");
const clientKeyInput = document.getElementById("clientKeyInput");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("loginMessage");

const params = new URLSearchParams(window.location.search);
const nextPath = params.get("next")?.startsWith("/") ? params.get("next") : "/";

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginButton.disabled = true;
  loginMessage.textContent = "Checking key";
  loginMessage.className = "auth-message warn";

  try {
    const response = await fetch("/client/login", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        clientKey: clientKeyInput.value,
        next: nextPath
      })
    });

    if (!response.ok) {
      throw new Error(`login returned ${response.status}`);
    }

    const data = await response.json();
    window.location.href = typeof data.next === "string" && data.next.startsWith("/") ? data.next : "/";
  } catch {
    loginMessage.textContent = "Invalid client key";
    loginMessage.className = "auth-message bad";
    clientKeyInput.select();
  } finally {
    loginButton.disabled = false;
  }
});
