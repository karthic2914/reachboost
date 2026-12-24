const token = process.env.REACHBOOST_ADMIN_TOKEN;

if (!token) {
  console.error("Admin token missing");
  process.exit(1);
}

const endpoint =
  "http://127.0.0.1:3000/api/promotions/execute";

let running = true;

process.on("SIGINT", () => {
  running = false;
});

process.on("SIGTERM", () => {
  running = false;
});

console.log("ReachBoost promotion worker started");

while (running) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(30000)
    });

    const result = await response.json();

    console.log(
      new Date().toISOString(),
      result.status || "unavailable"
    );

    if (result.status === "published") {
      console.log("Promotion published:", result.actionId);
    }

    if (result.status === "uncertain") {
      console.log("Publication requires verification");
    }

  } catch {
    console.log("Promotion service unavailable");
  }

  if (running) {
    await new Promise(resolve =>
      setTimeout(resolve, 30000)
    );
  }
}

console.log("Promotion worker stopped");
