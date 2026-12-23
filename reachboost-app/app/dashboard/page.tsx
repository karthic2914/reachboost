"use client";

import { useState } from "react";
export default function Dashboard() {
  const [platform, setPlatform] = useState("");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  return (
    <div className="container py-4">

      <h1 className="fw-bold">Campaign Dashboard</h1>

      <p className="text-muted">
        Discover new audiences. Grow your reach organically.
      </p>

      <div className="row g-3 mb-4">

        <div className="col-md-4">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <p className="text-muted">Total Campaigns</p>
              <h2 className="fw-bold">0</h2>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <p className="text-muted">Post Views</p>
              <h2 className="fw-bold">0</h2>
            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <p className="text-muted">Engagements</p>
              <h2 className="fw-bold">0</h2>
            </div>
          </div>
        </div>

      </div>
     <div className="card border-0 shadow-sm mb-4">
  <div className="card-body p-4">

    <h4 className="fw-bold">Create a Campaign</h4>

    <p className="text-muted">
      Discover opportunities to grow your organic reach.
    </p>

    <hr />

    <div className="mb-4">
  <label className="form-label">Select Platform</label>

  <div className="d-flex gap-3 flex-wrap">

    <button className={platform === "LinkedIn"
  ? "btn btn-linkedin active"
  : "btn btn-linkedin"} onClick={() => setPlatform("LinkedIn")}>
      <i className="bi bi-linkedin me-2"></i>
      LinkedIn
    </button>

    <button className={platform === "Facebook"
  ? "btn btn-facebook active"
  : "btn btn-facebook"} onClick={() => setPlatform("Facebook")}>
      <i className="bi bi-facebook me-2"></i>
      Facebook
    </button>

    <button className={platform === "YouTube"
  ? "btn btn-youtube active"
  : "btn btn-youtube"} onClick={() => setPlatform("YouTube")}>
      <i className="bi bi-youtube me-2"></i>
      YouTube
    </button>

  </div>
</div>

    <div className="mb-3">
      <label className="form-label">Social Media Post URL</label>
      <input
        type="url"
        className="form-control"
        placeholder={`Enter your ${platform || "social media"} URL`}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
    </div>

    <div className="mb-3">
      <label className="form-label">Content Topic</label>
      <input
        type="text"
        className="form-control"
        placeholder="e.g. AI coding tools"
        value={content}
        onChange={(e) => setContent(e.target.value)}
      />
    </div>

    <div className="mb-3">
      <label className="form-label">Target Audience</label>
      <input
        type="text"
        className="form-control"
        placeholder="e.g. Technology professionals"
      />
    </div>

    <button className="btn btn-primary px-4">
      <i className="bi bi-rocket-takeoff me-2"></i>
      Boost My Reach
    </button>

  </div>
</div>
<div className="card border-0 shadow-sm">
  <div className="card-body p-4">

    <h4 className="fw-bold">Recent Campaigns</h4>

    <hr />

    <div className="text-center py-4">
      <h5>No campaigns yet</h5>
      <p className="text-muted">
        Create your first campaign to get started.
      </p>
    </div>

  </div>
</div>
    </div>
  );
}