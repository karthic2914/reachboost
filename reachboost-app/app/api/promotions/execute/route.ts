import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { pool } from "../../../lib/db";
import { publishLinkedIn } from "../../../lib/linkedin-publisher";

export async function POST(request: Request) {
  const secret = process.env.REACHBOOST_ADMIN_TOKEN;

  const actual = Buffer.from(
    request.headers.get("authorization") || ""
  );

  const expected = Buffer.from("Bearer " + secret);

  if (
    !secret ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  ) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const result = await pool.query(`
      WITH next_action AS (
        SELECT p.id
        FROM promotion_actions p
        JOIN linkedin_accounts a
          ON a.id = p.account_id
        JOIN campaigns campaign ON campaign.id=p.campaign_id
        WHERE p.status = 'approved'
          AND p.approved_at IS NOT NULL
          AND p.channel = 'LinkedIn'
          AND (NOT p.acquisition_policy OR EXISTS (SELECT 1 FROM acquisition_policies ap WHERE ap.campaign_id=p.campaign_id AND ap.account_id=p.account_id AND ap.revoked_at IS NULL AND ap.expires_at>NOW() AND EXISTS(SELECT 1 FROM jsonb_array_elements(ap.variants) v WHERE v->>'title'=p.title AND v->>'commentary'=p.commentary)))
          AND p.scheduled_at <= NOW()
          AND a.token_expires_at > NOW()
          AND campaign.growth_state NOT IN ('paused','stopped','completed','goal_achieved')
          AND (campaign.growth_ends_at IS NULL OR campaign.growth_ends_at > NOW())
          AND NOT EXISTS (SELECT 1 FROM promotion_actions recent WHERE recent.account_id=p.account_id AND recent.channel=p.channel AND recent.id<>p.id AND (recent.status IN ('processing','uncertain') OR (recent.status='published' AND recent.published_at>NOW()-interval '24 hours')))
          AND pg_try_advisory_xact_lock(hashtextextended('promotion-account:'||p.account_id::text,0))
        ORDER BY p.scheduled_at, p.id
        LIMIT 1
        FOR UPDATE OF p SKIP LOCKED
      )
      UPDATE promotion_actions p
      SET status = 'processing'
      FROM next_action n, campaigns c
      WHERE p.id = n.id
        AND c.id = p.campaign_id
      RETURNING p.*, c.post_url
    `);

    const action = result.rows[0];

    if (!action) {
      return NextResponse.json({
        status: "idle",
        message: "No approved promotions"
      });
    }

    try {
      let destination=action.post_url;
      if(action.tracking_enabled){const base=new URL(process.env.REACHBOOST_PUBLIC_URL||'');if(base.protocol!=='https:'||base.username||base.password||base.port||base.hostname==='localhost'||base.hostname.endsWith('.app.github.dev'))throw Error('Public URL unavailable');const link=new URL('/api/referral',base);link.searchParams.set('id',String(action.id));destination=link.href;}
      const published = await publishLinkedIn(
        String(action.account_id),
        destination,
        action.title,
        action.commentary
      );

      await pool.query(`
        UPDATE promotion_actions
        SET status = 'published',
            published_at = NOW(),
            external_post_id = $2,
            last_error = NULL
        WHERE id = $1
          AND status = 'processing'
      `, [action.id, published.postId]);

      return NextResponse.json({
        status: "published",
        actionId: action.id,
        postId: published.postId
      });

    } catch {
      await pool.query(`
        UPDATE promotion_actions
        SET status = 'uncertain',
            last_error = 'Publication requires verification'
        WHERE id = $1
          AND status = 'processing'
      `, [action.id]);

      return NextResponse.json({
        status: "uncertain",
        actionId: action.id,
        message: "Verify before retrying"
      }, { status: 502 });
    }

  } catch {
    return NextResponse.json(
      { error: "Promotion execution unavailable" },
      { status: 503 }
    );
  }
}
