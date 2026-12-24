"use client";

import { useState } from "react";

type Account = {
  id: string;
  display_name: string;
  token_expires_at: string;
  active: boolean;
};

export default function LinkedInConnection() {
  const [admin, setAdmin] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const connected = accounts.some(a => a.active);

  async function handleAction(connect: boolean) {
    setBusy(true);
    setMessage("");

    try {
      const response = await fetch(
        connect
          ? "/api/auth/linkedin"
          : "/api/auth/linkedin/status",
        {
          method: connect ? "POST" : "GET",
          headers: {
            Authorization: `Bearer ${admin}`
          },
          cache: "no-store"
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Request failed");
      }

      if (connect) {
        window.location.assign(data.authorizationUrl);
      } else {
        setAccounts(data.accounts || []);
        setChecked(true);
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Connection failed"
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card mt-3">
      <div className="card-body p-4">
        <div className="d-flex align-items-center gap-3">
          <i className="bi bi-linkedin fs-1"
             style={{color:"#0a66c2"}} />
          <div className="flex-grow-1">
            <h5 className="mb-1">LinkedIn integration</h5>
            <small className="text-secondary">
              Connect your personal LinkedIn account
            </small>
          </div>
          <span className={
            connected
              ? "badge text-bg-success"
              : "badge text-bg-light"
          }>
            {!checked ? "Not verified" :
              connected ? "Connected" : "Not connected"}
          </span>
        </div>

        <hr />

        {accounts.map(account => (
          <div key={account.id}
               className="border rounded p-3 mb-3">
            <strong>{account.display_name}</strong>
            <div className="small text-secondary">
              {account.active ? "Active" : "Expired"}
              {" · Expires "}
              {new Date(account.token_expires_at)
                .toLocaleDateString()}
            </div>
          </div>
        ))}

        <label className="form-label small">
          ReachBoost admin token
        </label>

        <input
          type="password"
          className="form-control mb-3"
          value={admin}
          autoComplete="off"
          placeholder="Enter admin token"
          onChange={e => {
            setAdmin(e.target.value);
            setAccounts([]);
            setChecked(false);
          }}
        />

        <div className="d-flex gap-2 flex-wrap">
          <button
            className="btn text-white"
            style={{background:"#0a66c2"}}
            disabled={busy || !admin.trim()}
            onClick={() => handleAction(true)}
          >
            <i className="bi bi-linkedin me-2"/>
            {connected ? "Reconnect LinkedIn" :
              "Connect LinkedIn"}
          </button>

          <button
            className="btn btn-outline-secondary"
            disabled={busy || !admin.trim()}
            onClick={() => handleAction(false)}
          >
            <i className="bi bi-arrow-clockwise me-2"/>
            Check status
          </button>
        </div>

        {busy && (
          <p className="small mt-3">Please wait...</p>
        )}

        {message && (
          <div className="alert alert-warning mt-3 mb-0">
            {message}
          </div>
        )}

        <div className="small text-secondary mt-3">
          <i className="bi bi-shield-lock me-2"/>
          Secure OAuth 2.0 · Encrypted token storage
        </div>
      </div>
    </div>
  );
}
