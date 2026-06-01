document.addEventListener("DOMContentLoaded", () => {
  const logoutButton = document.getElementById("logoutButton");
  if (!logoutButton) return;

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    try {
      await fetch("/client/logout", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin"
      });
    } finally {
      window.location.href = "/login";
    }
  });
});

function redirectToLogin() {
  const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
  window.location.href = `/login?next=${next}`;
}

window.redirectToLogin = redirectToLogin;
