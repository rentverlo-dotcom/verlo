"use client"

import {
  useCallback,
  useEffect,
  useState,
} from "react"

import {
  useRouter,
} from "next/navigation"

import {
  supabase,
} from "@/lib/supabase/client"

import VerloBrand from "@/components/VerloBrand"
import VisitMomentSavings from "@/components/VisitMomentSavings"
import { trackPostHog } from "@/lib/posthog-client"

import PushSubscribeButton from "@/components/PushSubscribeButton"
import MyCaucionStatus from "@/components/powermarket/MyCaucionStatus"
import SoloCaucionPanel from "@/components/solo-caucion/SoloCaucionPanel"
import MySignaturaContractSigning from "@/components/signatura/MySignaturaContractSigning"
import DirectContactActions from "@/components/DirectContactActions"
import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import MySignaturaIdentityStatus from "@/components/signatura/MySignaturaIdentityStatus"
import MyGuarantorPortal from "@/components/guarantors/MyGuarantorPortal"
import MyGuarantorInvite from "@/components/guarantors/MyGuarantorInvite"
import OwnerGuarantorReview from "@/components/guarantors/OwnerGuarantorReview"
import OwnerCaucionStatus from "@/components/powermarket/OwnerCaucionStatus"

type Role =
  | "tenant"
  | "owner"

type Stage = {
  key: string
  label: string
  action: string
}

type Counterpart = {
  desired_property_types?: string[] | null
  income_range?: string | null
  income_proof_type?: string | null
  guarantee_types?: string[] | null
  accepted_income_proof_types?: string[] | null
  accepted_guarantee_types?: string[] | null
  min_income_ratio?: number | null
  expenses_amount?: number | null
  identity_verified?: boolean

  id?: string

  zone?: string | null
  area_macro?: string | null

  neighborhood_labels?:
    string[] | null

  neighborhood_slug?:
    string | null

  desired_property_type?:
    string | null

  desired_rooms?:
    string | null

  budget_range?:
    string | null

  budget_max?:
    number | null

  move_timing?:
    string | null

  property_type?:
    string | null

  property_rooms?:
    string | null

  approx_price?:
    string | null

  approx_price_number?:
    number | null

  availability_status?:
    string | null
}

type MatchMedia = {
  id: string
  type: "photo" | "video"
  url: string | null
  key: string | null
  content_type: string | null
  filename: string | null
}

type MatchItem = {
  direct_contact?: boolean
  visit_counterpart_first_name?: string | null
  visit_monthly_rent?: number | null
  caucion_prequalification?: "prequalified" | "alternative_offered" | null
  id: string
  role: Role
  score: number
  status: string
  created_at: string

  counterpart:
    Counterpart | null

  media:
    MatchMedia[]

  interest: {
    tenant: boolean
    owner: boolean
    ready: boolean
  }

  post_visit: {
    tenant:
      string | null

    owner:
      string | null
  }

  stage:
    Stage

  contract:
    {
      id: string
      status: string

      monthly_price:
        number | null

      deposit:
        number | null

      start_date:
        string | null

      end_date:
        string | null

      tenant_agreed_at:
        string | null

      owner_agreed_at:
        string | null
    } | null

  rental:
    {
      id: string
      status: string
      start_date: string
      end_date: string
    } | null

  action_url:
    string | null
}

type DashboardData = {
  ok: true
  insurance_requested_at?:string|null

  user: {
    id: string
    email: string
    full_name:
      string | null

    lead_id: string
    role: string
  }

  intake: {
    id: string
    role: string
    intent: string
    created_at: string

    tenant: {
      zone:
        string | null

      area_macro:
        string | null

      neighborhoods:
        string[] | null

      property_type:
        string | null

      rooms:
        string | null

      budget_range:
        string | null

      budget_max:
        number | null

      move_timing:
        string | null
    } | null

    owner: {
      zone:
        string | null

      neighborhood:
        string | null

      property_type:
        string | null

      rooms:
        string | null

      price:
        string | null

      price_number:
        number | null

      availability:
        string | null
      media: MatchMedia[]
    } | null
  }

  summary: {
    matches: number
    operations: number
    rentals: number
  }

  matches:
    MatchItem[]

  operations:
    MatchItem[]

  rentals:
    Array<{
      id: string
      status: string
      start_date: string
      end_date: string
    }>
}

const styles = `
  .mv-root {
    --pink: #f2a8a9;
    --pink-dark: #c37986;
    --black: #050002;
    --soft: #f2ebec;
    --cream: #efefea;
    --blue: #74bedc;
    --yellow: #e7c776;
    --white: #ffffff;

    min-height: 100vh;

    background:
      radial-gradient(
        circle at 8% 4%,
        rgba(242, 168, 169, 0.48),
        transparent 28%
      ),
      radial-gradient(
        circle at 92% 32%,
        rgba(231, 199, 118, 0.22),
        transparent 24%
      ),
      radial-gradient(
        circle at 84% 90%,
        rgba(116, 190, 220, 0.18),
        transparent 28%
      ),
      var(--soft);

    color:
      var(--black);

    font-family:
      Inter,
      system-ui,
      -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      sans-serif;
  }

  .mv-root * {
    box-sizing:
      border-box;
  }

  .mv-nav {
    min-height:
      76px;

    display:
      flex;

    align-items:
      center;

    background:
      rgba(
        242,
        235,
        236,
        0.78
      );

    border-bottom:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    backdrop-filter:
      blur(20px);

    position:
      sticky;

    top:
      0;

    z-index:
      30;
  }

  .mv-container {
    width:
      min(
        1180px,
        calc(100% - 40px)
      );

    margin:
      0 auto;
  }

  .mv-nav-inner {
    display:
      flex;

    align-items:
      center;

    justify-content:
      space-between;

    gap:
      20px;
  }

  .mv-nav-actions {
    display:
      flex;

    align-items:
      center;

    gap:
      10px;
  }

  .mv-push-cta {
    flex: 0 1 320px;
    min-width: 0;
  }

  .mv-push-cta > button {
    width: 100%;
  }

  .mv-user {
    max-width:
      220px;

    white-space:
      nowrap;

    overflow:
      hidden;

    text-overflow:
      ellipsis;

    font-size:
      13px;

    font-weight:
      850;

    color:
      rgba(
        5,
        0,
        2,
        0.58
      );
  }

  .mv-logout {
    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.12
      );

    background:
      rgba(
        255,
        255,
        255,
        0.7
      );

    color:
      var(--black);

    min-height:
      40px;

    padding:
      0 16px;

    border-radius:
      999px;

    font-weight:
      900;

    cursor:
      pointer;
  }

  .mv-main {
    padding:
      64px 0 90px;
  }

  .mv-hero {
    display:
      grid;

    grid-template-columns:
      minmax(
        0,
        1.5fr
      )
      minmax(
        300px,
        0.8fr
      );

    gap:
      24px;

    align-items:
      stretch;
  }

  .mv-hero-copy {
    padding:
      36px 0;
  }

  .mv-eyebrow {
    display:
      inline-flex;

    align-items:
      center;

    gap:
      8px;

    padding:
      9px 13px;

    border-radius:
      999px;

    background:
      rgba(
        255,
        255,
        255,
        0.72
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    font-size:
      12px;

    font-weight:
      950;

    letter-spacing:
      0.08em;

    text-transform:
      uppercase;
  }

  .mv-eyebrow-dot {
    width:
      8px;

    height:
      8px;

    border-radius:
      999px;

    background:
      var(--pink-dark);
  }

  .mv-title {
    margin:
      22px 0 0;

    max-width:
      760px;

    font-size:
      clamp(
        54px,
        8vw,
        102px
      );

    line-height:
      0.87;

    letter-spacing:
      -0.085em;

    font-weight:
      950;
  }

  .mv-title em {
    font-family:
      Georgia,
      "Times New Roman",
      serif;

    font-style:
      italic;

    font-weight:
      400;

    letter-spacing:
      -0.055em;
  }

  .mv-subtitle {
    margin:
      24px 0 0;

    max-width:
      620px;

    color:
      rgba(
        5,
        0,
        2,
        0.62
      );

    font-size:
      18px;

    line-height:
      1.5;

    font-weight:
      650;
  }

  .mv-summary {
    display:
      grid;

    grid-template-columns:
      repeat(
        3,
        minmax(
          0,
          1fr
        )
      );

    min-width:
      0;

    gap:
      10px;

    padding:
      18px;

    border-radius:
      34px;

    background:
      rgba(
        255,
        255,
        255,
        0.72
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 24px 70px
      rgba(
        5,
        0,
        2,
        0.07
      );
  }

  .mv-stat {
    min-width:
      0;

    min-height:
      124px;

    padding:
      18px;

    border-radius:
      24px;

    background:
      rgba(
        242,
        235,
        236,
        0.62
      );

    display:
      flex;

    flex-direction:
      column;

    justify-content:
      space-between;
  }

  .mv-stat strong {
    font-size:
      42px;

    line-height:
      1;

    letter-spacing:
      -0.06em;
  }

  .mv-stat span {
    max-width:
      100%;

    overflow-wrap:
      anywhere;

    font-size:
      11px;

    font-weight:
      900;

    text-transform:
      uppercase;

    letter-spacing:
      0.06em;

    color:
      rgba(
        5,
        0,
        2,
        0.48
      );
  }

  .mv-how {
    margin-top:
      30px;

    padding:
      24px;

    border-radius:
      30px;

    background:
      rgba(
        255,
        255,
        255,
        0.76
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 18px 50px
      rgba(
        5,
        0,
        2,
        0.05
      );
  }

  .mv-how h2 {
    margin:
      0;

    font-size:
      24px;

    letter-spacing:
      -0.035em;
  }

  .mv-how p {
    margin:
      10px 0 0;

    color:
      rgba(
        5,
        0,
        2,
        0.62
      );

    line-height:
      1.5;

    font-weight:
      650;
  }

  .mv-how-flow {
    margin-top:
      18px;

    display:
      grid;

    grid-template-columns:
      repeat(
        5,
        minmax(
          0,
          1fr
        )
      );

    gap:
      10px;
  }

  .mv-how-step {
    padding:
      15px;

    border-radius:
      19px;

    background:
      rgba(
        242,
        235,
        236,
        0.72
      );

    font-size:
      13px;

    line-height:
      1.4;

    font-weight:
      800;
  }

  .mv-how-step b {
    display:
      block;

    margin-bottom:
      6px;

    color:
      var(--pink-dark);

    font-size:
      11px;

    letter-spacing:
      0.08em;

    text-transform:
      uppercase;
  }

  .mv-how-alert {
    margin-top:
      14px;

    padding:
      17px 18px;

    border-radius:
      20px;

    background:
      var(--black);

    color:
      white;
  }

  .mv-how-alert strong {
    display:
      block;

    font-size:
      16px;
  }

  .mv-how-alert span {
    display:
      block;

    margin-top:
      5px;

    color:
      rgba(
        255,
        255,
        255,
        0.76
      );

    font-size:
      13px;

    line-height:
      1.45;
  }

  .mv-section {
    margin-top:
      68px;
  }

  .mv-section-heading {
    display:
      flex;

    align-items:
      end;

    justify-content:
      space-between;

    gap:
      20px;

    margin-bottom:
      20px;
  }

  .mv-section-kicker {
    display:
      block;

    margin-bottom:
      8px;

    font-size:
      11px;

    font-weight:
      950;

    letter-spacing:
      0.12em;

    text-transform:
      uppercase;

    color:
      var(--pink-dark);
  }

  .mv-section-heading h2 {
    margin:
      0;

    font-size:
      clamp(
        32px,
        4vw,
        48px
      );

    line-height:
      0.95;

    letter-spacing:
      -0.055em;
  }

  .mv-section-heading p {
    margin:
      0;

    max-width:
      420px;

    color:
      rgba(
        5,
        0,
        2,
        0.54
      );

    line-height:
      1.45;

    font-size:
      14px;

    font-weight:
      650;

    text-align:
      right;
  }

  .mv-intake-card {
    padding:
      28px;

    border-radius:
      34px;

    background:
      rgba(
        255,
        255,
        255,
        0.78
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 24px 70px
      rgba(
        5,
        0,
        2,
        0.06
      );
  }

  .mv-owner-gallery {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
    gap: 12px;
    margin-top: 24px;
  }

  .mv-owner-gallery-item {
    margin: 0;
    min-width: 0;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 20px;
    background: rgba(5, 0, 2, 0.06);
  }

  .mv-owner-gallery-item img,
  .mv-owner-gallery-item video {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }

  .mv-intake-top {
    display:
      flex;

    align-items:
      center;

    justify-content:
      space-between;

    gap:
      16px;
  }

  .mv-intake-title {
    margin:
      0;

    font-size:
      27px;

    line-height:
      1;

    letter-spacing:
      -0.04em;
  }

  .mv-pill {
    display:
      inline-flex;

    align-items:
      center;

    width:
      fit-content;

    min-height:
      30px;

    padding:
      0 11px;

    border-radius:
      999px;

    font-size:
      11px;

    line-height:
      1;

    font-weight:
      950;

    letter-spacing:
      0.06em;

    text-transform:
      uppercase;

    background:
      rgba(
        242,
        168,
        169,
        0.22
      );

    color:
      #7b3846;
  }

  .mv-pill.blue {
    background:
      rgba(
        116,
        190,
        220,
        0.18
      );

    color:
      #255a6d;
  }

  .mv-pill.yellow {
    background:
      rgba(
        231,
        199,
        118,
        0.25
      );

    color:
      #725c1f;
  }

  .mv-pill.black {
    background:
      var(--black);

    color:
      white;
  }

  .mv-info-grid {
    display:
      grid;

    grid-template-columns:
      repeat(
        4,
        minmax(
          0,
          1fr
        )
      );

    gap:
      12px;

    margin-top:
      24px;
  }

  .mv-info {
    padding:
      17px;

    border-radius:
      21px;

    background:
      rgba(
        242,
        235,
        236,
        0.65
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.05
      );
  }

  .mv-info span {
    display:
      block;

    font-size:
      11px;

    font-weight:
      900;

    letter-spacing:
      0.06em;

    text-transform:
      uppercase;

    color:
      rgba(
        5,
        0,
        2,
        0.42
      );
  }

  .mv-info strong {
    display:
      block;

    margin-top:
      7px;

    font-size:
      15px;

    line-height:
      1.35;
  }

  .mv-grid {
    display:
      grid;

    grid-template-columns:
      repeat(
        2,
        minmax(
          0,
          1fr
        )
      );

    gap:
      16px;
  }

  .mv-match-card {
    padding:
      24px;

    border-radius:
      30px;

    background:
      rgba(
        255,
        255,
        255,
        0.8
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 18px 50px
      rgba(
        5,
        0,
        2,
        0.05
      );
  }

  .mv-media {
    width:
      100%;

    aspect-ratio:
      4 / 3;

    border-radius:
      22px;

    overflow:
      hidden;

    background:
      rgba(
        5,
        0,
        2,
        0.06
      );

    margin-bottom:
      12px;
  }

  .mv-media img,
  .mv-media video {
    width:
      100%;

    height:
      100%;

    object-fit:
      cover;

    display:
      block;
  }

  .mv-match-card {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
  }
  .mv-match-card > .mv-action,
  .mv-match-card > .mv-action.disabled {
    margin-top: auto;
  }

  .mv-media-empty {
    width:
      100%;

    height:
      100%;

    display:
      grid;

    place-items:
      center;

    font-size:
      13px;

    font-weight:
      850;

    color:
      rgba(
        5,
        0,
        2,
        0.42
      );
  }

  .mv-thumbs {
    display:
      flex;

    gap:
      8px;

    overflow-x:
      auto;

    margin:
      0 0 18px;
  }

  .mv-thumb {
    width:
      64px;

    height:
      48px;

    flex:
      0 0 auto;

    padding:
      0;

    border:
      2px solid
      transparent;

    border-radius:
      10px;

    overflow:
      hidden;

    background:
      rgba(
        5,
        0,
        2,
        0.06
      );

    cursor:
      pointer;
  }

  .mv-thumb.active {
    border-color:
      var(--black);
  }

  .mv-thumb img,
  .mv-thumb video {
    width:
      100%;

    height:
      100%;

    object-fit:
      cover;

    display:
      block;
  }

  .mv-match-top {
    display:
      flex;

    align-items:
      flex-start;

    justify-content:
      space-between;

    gap:
      12px;
  }

  .mv-score {
    font-size:
      34px;

    font-weight:
      950;

    letter-spacing:
      -0.06em;

    line-height:
      1;
  }

  .mv-score span {
    font-size:
      15px;

    letter-spacing:
      -0.02em;
  }

  .mv-match-title {
    margin:
      24px 0 0;

    font-size:
      27px;

    line-height:
      1;

    letter-spacing:
      -0.045em;
  }

  .mv-match-copy {
    margin:
      10px 0 0;

    color:
      rgba(
        5,
        0,
        2,
        0.56
      );

    line-height:
      1.5;

    font-size:
      14px;

    font-weight:
      650;
  }

  .mv-profile{display:grid;gap:10px;margin:14px 0 16px}
  .mv-profile-identity{font-size:12px;font-weight:800;background:#f2eeee;color:#685b60;border-radius:12px;padding:9px 12px}
  .mv-profile-identity.verified{background:#e3f1f7;color:#17638c}
  .mv-profile-section{background:#fffaf8;border:1px solid #e5d9dc;border-radius:15px;padding:14px}
  .mv-profile-section h4{font-size:14px;font-weight:900;margin:0 0 10px;letter-spacing:-.02em}
  .mv-profile-section dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0}
  .mv-profile-section dl>div{min-width:0}
  .mv-profile-section dt{font-size:11px;font-weight:700;color:#72656b;line-height:1.3;margin-bottom:4px}
  .mv-profile-section dd{font-size:13px;line-height:1.4;font-weight:800;overflow-wrap:anywhere;margin:0}
  .mv-profile-note{font-size:12px;line-height:1.5;color:#72656b;margin:0}
  .mv-mini-grid {
    display:
      grid;

    grid-template-columns:
      repeat(
        2,
        1fr
      );

    gap:
      8px;

    margin-top:
      20px;
  }

  .mv-mini {
    padding:
      12px;

    border-radius:
      16px;

    background:
      rgba(
        242,
        235,
        236,
        0.65
      );
  }

  .mv-mini span {
    display:
      block;

    font-size:
      10px;

    font-weight:
      900;

    text-transform:
      uppercase;

    letter-spacing:
      0.05em;

    color:
      rgba(
        5,
        0,
        2,
        0.4
      );
  }

  .mv-mini strong {
    display:
      block;

    margin-top:
      4px;

    font-size:
      13px;
  }

  .mv-action {
    width:
      100%;

    min-height:
      54px;

    margin-top:
      20px;

    padding:
      0 20px;

    border:
      2px solid #050002;

    border-radius:
      18px;

    background:
      #F2A8A9;

    color:
      #050002;

    box-shadow:
      0 6px 0 #050002, 0 12px 20px rgba(5,0,2,.14);

    font-family:
      inherit;

    font-size:
      13px;

    font-weight:
      900;

    letter-spacing:
      .03em;

    cursor:
      pointer;

    display:
      inline-flex;

    align-items:
      center;

    justify-content:
      center;

    text-decoration:
      none;
  }

  .mv-action:active:not(.disabled) {
    transform: translateY(4px);
    box-shadow: 0 2px 0 #050002;
  }

  .mv-action:focus-visible {
    outline: 3px solid #050002;
    outline-offset: 4px;
  }

  .mv-action.disabled {
    opacity:
      0.38;

    pointer-events:
      none;
  }

  .mv-empty {
    padding:
      32px;

    border-radius:
      30px;

    border:
      1px dashed
      rgba(
        5,
        0,
        2,
        0.16
      );

    background:
      rgba(
        255,
        255,
        255,
        0.42
      );

    color:
      rgba(
        5,
        0,
        2,
        0.52
      );

    font-size:
      15px;

    line-height:
      1.5;

    font-weight:
      700;
  }

  .mv-loading,
  .mv-error {
    min-height:
      calc(
        100vh - 76px
      );

    display:
      grid;

    place-items:
      center;

    padding:
      30px;
  }

  .mv-state-card {
    width:
      min(
        520px,
        100%
      );

    padding:
      36px;

    border-radius:
      32px;

    background:
      rgba(
        255,
        255,
        255,
        0.82
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    text-align:
      center;
  }

  .mv-state-card h1 {
    margin:
      0;

    font-size:
      42px;

    letter-spacing:
      -0.055em;
  }

  .mv-state-card p {
    margin:
      14px 0 0;

    color:
      rgba(
        5,
        0,
        2,
        0.56
      );

    line-height:
      1.5;
  }

  @media (
    max-width: 900px
  ) {
    .mv-hero {
      grid-template-columns:
        1fr;
    }

    .mv-summary {
      max-width:
        520px;
    }

    .mv-info-grid {
      grid-template-columns:
        repeat(
          2,
          minmax(
            0,
            1fr
          )
        );
    }

    .mv-grid {
      grid-template-columns:
        1fr;
    }
  }

  @media (
    max-width: 620px
  ) {
    .mv-nav {
      min-height:
        66px;
    }

    .mv-container {
      width:
        min(
          100% - 28px,
          1180px
        );
    }

    .mv-user {
      display:
        none;
    }

    .mv-nav-inner {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 10px 12px;
      padding: 12px 0 16px;
    }

    .mv-nav-inner > a {
      grid-column: 1;
      grid-row: 1;
      justify-self: start;
    }

    .mv-nav-actions {
      grid-column: 2;
      grid-row: 1;
    }

    .mv-push-cta {
      grid-column: 1 / -1;
      grid-row: 2;
      width: 100%;
      min-width: 0;
    }

    .mv-push-cta > button {
      max-width: none;
    }

    .mv-main {
      padding:
        36px 0 64px;
    }

    .mv-hero-copy {
      padding:
        12px 0;
    }

    .mv-title {
      font-size:
        clamp(
          52px,
          17vw,
          78px
        );
    }

    .mv-summary {
      grid-template-columns:
        repeat(
          3,
          1fr
        );

      padding:
        10px;

      border-radius:
        26px;
    }

    .mv-stat {
      min-height:
        98px;

      padding:
        13px;

      border-radius:
        18px;
    }

    .mv-stat strong {
      font-size:
        30px;
    }

    .mv-stat span {
      font-size:
        9px;
    }

    .mv-section {
      margin-top:
        50px;
    }

    .mv-section-heading {
      display:
        block;
    }

    .mv-section-heading p {
      margin-top:
        10px;

      text-align:
        left;
    }

    .mv-intake-card,
    .mv-match-card {
      padding:
        20px;

      border-radius:
        26px;
    }

    .mv-info-grid {
      grid-template-columns:
        1fr;
    }

    .mv-how-flow {
      grid-template-columns:
        1fr;
    }
  }
`

function money(
  value:
    number |
    null |
    undefined
) {
  if (
    value === null ||
    value === undefined
  ) {
    return "—"
  }

  return new Intl.NumberFormat(
    "es-AR",
    {
      style:
        "currency",

      currency:
        "ARS",

      maximumFractionDigits:
        0,
    }
  ).format(
    value
  )
}

function humanize(
  value:
    string |
    null |
    undefined
) {
  if (!value) return "—"

  const map:
    Record<
      string,
      string
    > = {
      apartment:
        "Departamento",

      house:
        "Casa",

      room:
        "Habitación",

      hotel_room:
        "Habitación",

      tenant:
        "Inquilino",

      owner:
        "Propietario",

      both:
        "Inquilino y propietario",
      other: "Otra garantía",
      property_guarantee: "Garantía propietaria",
      surety_insurance: "Seguro de caución",
      salary_guarantors: "Garantes con recibo de sueldo",
      salary_receipt: "Recibo de sueldo",
      monotributo: "Monotributo",
      self_employed: "Autónomo",
      other_formal: "Otros ingresos comprobables",
      any: "Cualquier modalidad",
      none: "Sin declarar",
      caucion: "Seguro de caución",
      insurance: "Seguro de caución",
      available_now: "Disponible ahora",
      available: "Disponible",
      immediate: "Inmediata",

    }

  if (
    map[value]
  ) {
    return map[value]
  }

  return value
    .replace(
      /_/g,
      " "
    )
    .replace(
      /-/g,
      " "
    )
    .replace(
      /\b\w/g,
      character =>
        character.toUpperCase()
    )
}

function stageClass(
  key: string
) {
  if (
    key ===
      "rental_active" ||
    key ===
      "contract_agreed"
  ) {
    return "mv-pill black"
  }

  if (
    key ===
      "interest_action" ||
    key ===
      "post_visit_action" ||
    key ===
      "contract_acceptance_pending"
  ) {
    return "mv-pill yellow"
  }

  if (
    key ===
      "double_ok" ||
    key ===
      "second_double_ok" ||
    key ===
      "closing"
  ) {
    return "mv-pill blue"
  }

  return "mv-pill"
}

function getCardTitle(
  item:
    MatchItem
) {
  const counterpart =
    item.counterpart

  if (!counterpart) {
    return item.role ===
      "tenant"
      ? "Propiedad compatible"
      : "Inquilino compatible"
  }

  if (
    item.role ===
    "tenant"
  ) {
    const place =
      counterpart.zone ||
      counterpart.neighborhood_slug ||
      counterpart.area_macro

    const property =
      humanize(
        counterpart
          .property_type
      )

    if (
      place &&
      property !== "—"
    ) {
      return `${property} · ${humanize(
        place
      )}`
    }

    return (
      place
        ? humanize(
            place
          )
        : "Propiedad compatible"
    )
  }

  const neighborhoods =
    counterpart
      .neighborhood_labels

  const place =
    neighborhoods &&
    neighborhoods.length >
      0
      ? neighborhoods[0]
      : counterpart.zone ||
        counterpart.area_macro

  return place
    ? `Búsqueda en ${humanize(
        place
      )}`
    : "Inquilino compatible"
}

function InsuranceEnquiry({leadId,role,requested}:{leadId:string;role:string;requested?:string|null}) {
  const [sent,setSent]=useState(Boolean(requested))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  async function ask(){
    setBusy(true);setError("")
    try{
      const {data:{session}}=await supabase.auth.getSession()
      if(!session)throw new Error("Ingresá nuevamente a Mi VERLO.")
      const r=await fetch("/api/direct-contact",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action:"insurance_lead",lead_id:leadId})})
      const result=await r.json()
      if(!r.ok||!result.ok)throw new Error(result.error||"No pudimos registrar tu consulta.")
      setSent(true)
    }catch(e){setError(e instanceof Error?e.message:"Intentá de nuevo.")}
    finally{setBusy(false)}
  }
  return <section className="mv-profile-section" style={{margin:"0 0 16px"}}>
    <h4>{role==="owner"?"¿Requerís algún seguro para tu propiedad?":"¿Necesitás otros seguros?"}</h4>
    <p style={{fontSize:13,margin:"0 0 10px"}}>{role==="owner"?"Consultanos por incendio, hogar y otras coberturas.":"Consultanos por seguros de hogar, responsabilidad civil y otras coberturas."} Pedí una cotización sin compromiso.</p>
    <button type="button" className="mv-action" disabled={sent||busy} onClick={()=>void ask()}>{sent?"Solicitud de cotización registrada ✓":busy?"Registrando…":"Pedir cotización de otros seguros"}</button>
    {error&&<p role="alert">{error}</p>}
  </section>
}

function MatchDetails({item}:{item:MatchItem}) {
  const c=item.counterpart
  if(!c)return null
  const tenant=item.role==="tenant"
  const pretty=(xs?:string[]|null)=>xs?.filter(Boolean).map(humanize).join(" · ")||"No informado"
  const range=(v?:string|null)=>{if(!v)return "No informado";const parts=v.match(/^(\d+)-(\d+|plus)$/);return parts?parts[2]==="plus"?"Más de "+money(Number(parts[1])-1):Number(parts[1])===0?"Hasta "+money(Number(parts[2])):money(Number(parts[1]))+" a "+money(Number(parts[2])):v};
  const show=(v?:string|number|null)=>v===null||v===undefined||v===""?"No informado":String(v)
  const zone=c.neighborhood_labels?.filter(Boolean).join(" · ")||c.zone||c.area_macro||"No informada"
  const sections=tenant?[
    {title:"La propiedad",facts:[["Ubicación",zone],["Tipo",humanize(c.property_type)],["Ambientes",show(c.property_rooms)],["Disponibilidad",humanize(c.availability_status)]]},
    {title:"Costo mensual",facts:[["Alquiler",c.approx_price||money(c.approx_price_number)],["Expensas",c.expenses_amount==null?"A consultar":money(c.expenses_amount)],["Total informado",c.approx_price_number!=null&&c.expenses_amount!=null?money(Number(c.approx_price_number)+Number(c.expenses_amount)):"A confirmar"]]},
    {title:"Requisitos del propietario",facts:[["Garantías aceptadas",pretty(c.accepted_guarantee_types)],["Comprobantes de ingresos",pretty(c.accepted_income_proof_types)],["Relación ingresos / alquiler requerida",c.min_income_ratio?c.min_income_ratio+" veces el alquiler":"No informada"]]},
  ]:[
    {title:"Búsqueda del candidato",facts:[["Zonas de interés",zone],["Tipos de inmueble",c.desired_property_types?.length?pretty(c.desired_property_types):humanize(c.desired_property_type)],["Ambientes",show(c.desired_rooms)],["Cuándo necesita mudarse",humanize(c.move_timing)]]},
    {title:"Perfil económico",facts:[["Presupuesto de alquiler",c.budget_max!=null?money(c.budget_max):show(c.budget_range)],["Rango de ingresos declarado",range(c.income_range)],["Comprobante de ingresos declarado",humanize(c.income_proof_type)],["Garantías disponibles",pretty(c.guarantee_types)]]},
  ]
  return <div className="mv-profile">
    {!tenant&&<div className={"mv-profile-identity "+(c.identity_verified?"verified":"")}>{c.identity_verified?"✓ Identidad validada":"Identidad pendiente de validación"}</div>}
    {sections.map(section=><section className="mv-profile-section" key={section.title}>
      <h4>{section.title}</h4><dl>{section.facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value==="—"?"No informado":value}</dd></div>)}</dl>
    </section>)}
    <p className="mv-profile-note">{tenant?"La dirección exacta y las condiciones finales se coordinan con el propietario.":"Los datos económicos son declarados por el inquilino; la identidad validada no implica que los ingresos estén verificados."}</p>
  </div>
}

function MatchCard({
  item,
}: {
  item: MatchItem
}) {
  const [
    mediaIndex,
    setMediaIndex,
  ] =
    useState(0)

  const counterpart =
    item.counterpart

  const media =
    item.media?.[
      mediaIndex
    ] ||
    null

  const isTenant =
    item.role ===
    "tenant"

  const valueOne =
    isTenant
      ? humanize(
          counterpart
            ?.property_type
        )
      : humanize(
          counterpart
            ?.desired_property_type
        )

  const valueTwo =
    isTenant
      ? counterpart
          ?.property_rooms ||
        "—"
      : counterpart
          ?.desired_rooms ||
        "—"

  const price =
    isTenant
      ? counterpart
          ?.approx_price ||
        money(
          counterpart
            ?.approx_price_number
        )
      : money(
          counterpart
            ?.budget_max
        )

  return (
    <article className="mv-match-card">
      {(!item.direct_contact || isTenant) && (
        <>
          <div className="mv-media">
            {media?.url ? (
              media.type ===
              "video" ? (
                <video
                  src={
                    media.url
                  }
                  controls
                  playsInline
                />
              ) : (
                <img
                  src={
                    media.url
                  }
                  alt="Propiedad"
                />
              )
            ) : (
              <div className="mv-media-empty">
                Sin fotos cargadas
              </div>
            )}
          </div>

          {item.media &&
            item.media.length >
              1 && (
              <div className="mv-thumbs">
                {item.media.map(
                  (
                    itemMedia,
                    index
                  ) => (
                    <button
                      key={
                        itemMedia.id
                      }
                      type="button"
                      className={
                        index ===
                        mediaIndex
                          ? "mv-thumb active"
                          : "mv-thumb"
                      }
                      onClick={() =>
                        setMediaIndex(
                          index
                        )
                      }
                    >
                      {itemMedia.url ? (
                        itemMedia.type ===
                          "video" ? (
                          <video
                            src={
                              itemMedia.url
                            }
                            muted
                            playsInline
                          />
                        ) : (
                          <img
                            src={
                              itemMedia.url
                            }
                            alt=""
                          />
                        )
                      ) : null}
                    </button>
                  )
                )}
              </div>
            )}
        </>
      )}

      <div className="mv-match-top">
        <div className="mv-score">
          {Math.round(
            Number(
              item.score ||
              0
            )
          )}
          <span>
            %
          </span>
        </div>

        <span
          className={
            stageClass(
              item
                .stage
                .key
            )
          }
        >
          {
            item
              .stage
              .label
          }
        </span>
      </div>

      <h3 className="mv-match-title">
        {getCardTitle(
          item
        )}
      </h3>

      {!DIRECT_CONTACT_ENABLED && item.interest.ready && (!item.contract || item.contract.status === "draft") && !item.rental &&
        item.post_visit.tenant !== "yes" && item.post_visit.owner !== "yes" && (
          <VisitMomentSavings
            counterpartName={item.visit_counterpart_first_name}
            monthlyRent={item.visit_monthly_rent}
            compact
          />
      )}

      {!isTenant && item.caucion_prequalification && (
        <p style={{padding:"10px 14px",borderRadius:12,background:"#eff6ff",color:"#1e40af",fontSize:13,fontWeight:800,margin:"12px 0"}}>
          {item.caucion_prequalification === "prequalified" ? "Caución: inquilino precalificado" : "Caución: monto alternativo ofrecido"}
          <span style={{display:"block",fontSize:12,fontWeight:500,marginTop:4}}>No implica póliza emitida ni pagada.</span>
        </p>
      )}
      <p className="mv-match-copy">
        {isTenant
          ? "Esta propiedad coincide con los datos de tu búsqueda."
          : "Esta búsqueda coincide con los datos de tu propiedad."}
      </p>

      {item.direct_contact?<MatchDetails item={item}/>:<div className="mv-mini-grid">
        <div className="mv-mini">
          <span>
            {isTenant
              ? "Tipo"
              : "Busca"}
          </span>

          <strong>
            {valueOne}
          </strong>
        </div>

        <div className="mv-mini">
          <span>
            Ambientes
          </span>

          <strong>
            {valueTwo}
          </strong>
        </div>

        <div className="mv-mini">
          <span>
            {isTenant
              ? "Precio"
              : "Presupuesto"}
          </span>

          <strong>
            {price}
          </strong>
        </div>

        <div className="mv-mini">
          <span>
            Estado
          </span>

          <strong>
            {
              item
                .stage
                .label
            }
          </strong>
        </div>
      </div>}

      {item.direct_contact && (item.role === "owner" || item.role === "tenant") ? (
        <DirectContactActions matchId={item.id} role={item.role} />
      ) : item.action_url ? (
        <a
          href={
            item.action_url
          }
          className="mv-action"
        >
          {
            item
              .stage
              .action
          }
        </a>
      ) : (
        <span className="mv-action disabled">
          {
            item
              .stage
              .action
          }
        </span>
      )}
    </article>
  )
}

export default function MiVerloPage() {
  const [guarantorMode,setGuarantorMode] = useState(false)
  const router =
    useRouter()

  const [
    data,
    setData,
  ] =
    useState<DashboardData | null>(
      null
    )

  const [
    loading,
    setLoading,
  ] =
    useState(
      true
    )

  const [
    error,
    setError,
  ] =
    useState<string | null>(
      null
    )

  const load =
    useCallback(
      async () => {
        setLoading(
          true
        )

        setError(
          null
        )

        try {
          const {
            data:
              sessionData,
          } =
            await supabase
              .auth
              .getSession()

          let session =
            sessionData.session

          if (!session) {
            router.replace(
              "/login?next=%2Fmi-verlo"
            )

            return
          }

          let response =
            await fetch(
              "/api/mi-verlo",
              {
                method:
                  "GET",

                headers: {
                  Authorization:
                    `Bearer ${session.access_token}`,
                },

                cache:
                  "no-store",
              }
            )

          if (response.status === 401) {
            // A stale session must not bounce forever between Login and
            // Mi VERLO. Try a refresh once, then clear only this browser.
            const refreshed = await supabase.auth.refreshSession()
            if (refreshed.data.session && !refreshed.error) {
              session = refreshed.data.session
              response = await fetch("/api/mi-verlo", {
                method: "GET",
                headers: { Authorization: `Bearer ${session.access_token}` },
                cache: "no-store",
              })
            }
            if (response.status === 401) {
              await supabase.auth.signOut({ scope: "local" })
              router.replace("/login?next=%2Fmi-verlo")
              return
            }
          }

          const result =
            await response
              .json()
              .catch(
                () => ({})
              )

          if (
            !response.ok ||
            !result?.ok
          ) {
            // Guarantors are not rental leads and have no lead_intake profile.
            // A verified account may nevertheless be an invited guarantor.
            const guarantorResponse = await fetch("/api/guarantors/mine", {
              headers: { Authorization: `Bearer ${session.access_token}` }, cache: "no-store",
            })
            if (guarantorResponse.ok) {
              const guarantorResult = await guarantorResponse.json().catch(() => ({}))
              if (guarantorResult.ok && guarantorResult.guarantees?.length > 0) {
                setGuarantorMode(true)
                return
              }
            }
            throw new Error(
              result?.error ||
                "No pudimos cargar Mi Verlo."
            )
          }

          setData(
            result as DashboardData
          )
          trackPostHog("customer_private_page_opened", {
            area: "mi-verlo",
          })
        } catch (
          error
        ) {
          setError(
            error instanceof
              Error
              ? error.message
              : "No pudimos cargar Mi Verlo."
          )
        } finally {
          setLoading(
            false
          )
        }
      },
      [
        router,
      ]
    )

  useEffect(
    () => {
      load()
    },
    [
      load,
    ]
  )

  async function logout() {
    await supabase
      .auth
      .signOut()

    router.replace(
      "/"
    )
  }

  if (
    loading
  ) {
    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: styles }} />

        <div className="mv-root">
          <header className="mv-nav">
            <div className="mv-container">
              <VerloBrand />
            </div>
          </header>

          <main className="mv-loading">
            <div className="mv-state-card">
              <h1>
                Mi Verlo
              </h1>

              <p>
                Estamos cargando tu espacio.
              </p>
            </div>
          </main>
        </div>
      </>
    )
  }

  if (guarantorMode) return <MyGuarantorPortal onLogout={logout} />

  if (
    error ||
    !data
  ) {
    const missingProfile =
      error ===
      "User profile not found"

    const stateCard = (
      <div className="mv-state-card">
              {missingProfile ? (
                <>
                  <h1>
                    Todavía no tenés Mi Verlo
                  </h1>

                  <p>
                    Para empezar, cargá una búsqueda
                    o publicá una propiedad.
                  </p>

                  <a
                    href="/permanentes"
                    className="mv-action"
                  >
                    EMPEZAR EN VERLO
                  </a>

                  <button
                    type="button"
                    className="mv-action"
                    style={{
                      marginTop: "10px",
                      background: "rgba(5,0,2,.08)",
                      color: "#050002",
                    }}
                    onClick={
                      logout
                    }
                  >
                    SALIR
                  </button>
                </>
              ) : (
                <>
                  <h1>
                    No pudimos cargar
                  </h1>

                  <p>
                    {error ||
                      "Probá nuevamente."}
                  </p>

                  <button
                    type="button"
                    className="mv-action"
                    onClick={
                      load
                    }
                  >
                    REINTENTAR
                  </button>
                </>
              )}
            </div>
    )

    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: styles }} />

        <div className="mv-root">
          <header className="mv-nav">
            <div className="mv-container">
              <VerloBrand />
            </div>
          </header>

          <main className="mv-error">
            {missingProfile ? <SoloCaucionPanel view="tenant" missingProfile showEntry fallback={stateCard} /> : stateCard}
          </main>
        </div>
      </>
    )
  }

  const name =
    data
      .user
      .full_name
      ?.split(" ")[0] ||
    ""

  const tenant =
    data
      .intake
      .tenant

  const owner =
    data
      .intake
      .owner

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: styles }} />

      <div className="mv-root">

     <header className="mv-nav">
  <div className="mv-container mv-nav-inner">
    <VerloBrand />

    <div className="mv-push-cta">
      <PushSubscribeButton
        leadId={data.user.lead_id}
        role={
          data.user.role === "owner"
            ? "owner"
            : "tenant"
        }
      />
    </div>

    <div className="mv-nav-actions">
      <span className="mv-user">
        {
          data
            .user
            .email
        }
      </span>

      <button
        type="button"
        className="mv-logout"
        onClick={
          logout
        }
      >
        Salir
      </button>
    </div>
  </div>
</header>

        <main className="mv-main">
          <div className="mv-container">

            <section className="mv-hero">
              <div className="mv-hero-copy">
                <span className="mv-eyebrow">
                  <span className="mv-eyebrow-dot" />
                  Tu espacio en Verlo
                </span>

                <h1 className="mv-title">
                  {name
                    ? `Hola, ${name}.`
                    : "Hola."}
                  <br />

                  <em>
                    Acá pasa todo.
                  </em>
                </h1>

                <p className="mv-subtitle">
                  Seguí tus matches, operaciones
                  y próximos pasos desde un solo lugar.
                </p>
              </div>

              <div className="mv-summary">
                <div className="mv-stat">
                  <strong>
                    {
                      data
                        .summary
                        .matches
                    }
                  </strong>

                  <span>
                    Matches
                  </span>
                </div>

                <div className="mv-stat">
                  <strong>
                    {
                      data
                        .summary
                        .operations
                    }
                  </strong>

                  <span>
                    Operaciones
                  </span>
                </div>

                <div className="mv-stat">
                  <strong>
                    {
                      data
                        .summary
                        .rentals
                    }
                  </strong>

                  <span>
                    Alquileres
                  </span>
                </div>
              </div>
            </section>

            {data.operations.some(item => Boolean(item.action_url) && item.contract?.status !== "agreed") && (
              <section className="mv-section" aria-label="Tus operaciones en curso">
                <div className="mv-section-heading">
                  <div>
                    <span className="mv-section-kicker">OPERACIONES EN CURSO</span>
                    <h2>Continuá donde quedaste</h2>
                  </div>
                  <p>Entrá directamente al próximo paso de cada operación, sin recorrer toda la página.</p>
                </div>
                <div className="mv-grid">
                  {data.operations.filter(item => Boolean(item.action_url) && item.contract?.status !== "agreed").map(item => (
                    <article className="mv-intake-card" key={"next-" + item.id}>
                      <h3 className="mv-intake-title">{getCardTitle(item)}</h3>
                      <p className="mv-match-copy">{item.stage.label}</p>
                      <a href={item.action_url!} className="mv-action">{item.stage.action}</a>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <section className="mv-how">
              <h2>
                Cómo funciona Verlo
              </h2>

              <p>
                Verlo hace el trabajo entre cada paso: buscamos coincidencias, validamos antes de avanzar y acompañamos a las dos partes hasta el contrato.
              </p>

              <div className="mv-how-flow">
                <div className="mv-how-step">
                  <b>1 · Inicio</b>
                  Publicás o buscás.
                </div>

                <div className="mv-how-step">
                  <b>2 · Match</b>
                  Verlo encuentra coincidencias compatibles.
                </div>

                <div className="mv-how-step">
                  <b>3 · Validación</b>
                  {DIRECT_CONTACT_ENABLED ? "El inquilino valida su identidad una sola vez, al solicitar el WhatsApp de un match." : "El inquilino muestra interés y completa su validación."}
                </div>

                <div className="mv-how-step">
                  <b>{DIRECT_CONTACT_ENABLED ? "4 · WhatsApp" : "4 · Ambos avanzan"}</b>
                  {DIRECT_CONTACT_ENABLED ? "Ambos pueden conversar y acordar la visita directamente." : "Se habilita el contacto, la visita y la confirmación."}
                </div>

                <div className="mv-how-step">
                  <b>5 · Contrato</b>
                  Completan los datos finales, Verlo genera el contrato y ambas partes lo aceptan.
                </div>
              </div>

              <div className="mv-how-alert">
                <strong>
                  Te avisamos nosotros
                </strong>

                <span>
                  Cuando haya un match o cualquier avance importante, Verlo te avisa por notificación y por email. No hace falta que estés entrando todo el tiempo.
                  {DIRECT_CONTACT_ENABLED && " Activá las notificaciones desde el botón de arriba y revisá también tu email y la carpeta de correo no deseado."}
                </span>
              </div>
            </section>

            {(data.user.role === "tenant" || (DIRECT_CONTACT_ENABLED && data.matches.some(item => item.role === "tenant"))) && <div id="direct-tenant-identity"><MySignaturaIdentityStatus statusOnly={DIRECT_CONTACT_ENABLED} /></div>}
            {DIRECT_CONTACT_ENABLED&&(data.user.role==="tenant"||data.user.role==="owner")&&<InsuranceEnquiry key={data.user.lead_id} leadId={data.user.lead_id} role={data.user.role} requested={data.insurance_requested_at}/>}
            <MySignaturaContractSigning contracts={[...data.matches,...data.operations].map(item=>item.contract).filter((c):c is NonNullable<typeof c>=>Boolean(c))} />
            <MyGuarantorPortal onLogout={logout} embedded hideWhenEmpty />
            {data.user.role === "owner" && <OwnerGuarantorReview />}
            {data.user.role === "tenant" && <MyGuarantorInvite contracts={[...data.matches,...data.operations].map(item=>item.contract).filter((c):c is NonNullable<typeof c>=>Boolean(c))} />}
            <SoloCaucionPanel view="tenant" showEntry />
            <MyCaucionStatus />
            <OwnerCaucionStatus />
            <section className="mv-section">
              <div className="mv-section-heading">
                <div>
                  <span className="mv-section-kicker">
                    TU ACTIVIDAD
                  </span>

                  <h2>
                    {tenant
                      ? "Mi búsqueda"
                      : owner
                        ? "Mi propiedad"
                        : "Mi registro"}
                  </h2>
                </div>

                <p>
                  Estos son los datos con los que Verlo
                  está trabajando para encontrar compatibilidades.
                </p>
              </div>

              <article className="mv-intake-card">
                <div className="mv-intake-top">
                  <h3 className="mv-intake-title">
                    {tenant
                      ? "Búsqueda activa"
                      : owner
                        ? "Propiedad activa"
                        : "Registro activo"}
                  </h3>

                  <span className="mv-pill black">
                    ACTIVO
                  </span>
                </div>

                {tenant && (
                  <div className="mv-info-grid">
                    <div className="mv-info">
                      <span>
                        Zona
                      </span>

                      <strong>
                        {tenant
                          .neighborhoods
                          ?.length
                          ? tenant
                              .neighborhoods
                              .join(", ")
                          : tenant.zone ||
                            tenant.area_macro ||
                            "—"}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Tipo
                      </span>

                      <strong>
                        {humanize(
                          tenant
                            .property_type
                        )}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Ambientes
                      </span>

                      <strong>
                        {tenant.rooms ||
                          "—"}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Presupuesto
                      </span>

                      <strong>
                        {money(
                          tenant
                            .budget_max
                        )}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Mudanza
                      </span>

                      <strong>
                        {humanize(
                          tenant
                            .move_timing
                        )}
                      </strong>
                    </div>
                  </div>
                )}

                {owner && owner.media?.some((item) => item.url) && (
                  <div className="mv-owner-gallery" aria-label="Fotos y videos de tu propiedad">
                    {owner.media.filter((item) => item.url).map((item) => (
                      <figure className="mv-owner-gallery-item" key={item.id}>
                        {item.type === "video" ? (
                          <video src={encodeURI(item.url!)} controls preload="metadata" />
                        ) : (
                          <img src={encodeURI(item.url!)} alt="Foto de tu propiedad" loading="lazy" />
                        )}
                      </figure>
                    ))}
                  </div>
                )}

                {owner && (
                  <div className="mv-info-grid">
                    <div className="mv-info">
                      <span>
                        Zona
                      </span>

                      <strong>
                        {humanize(
                          owner.zone ||
                          owner.neighborhood
                        )}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Tipo
                      </span>

                      <strong>
                        {humanize(
                          owner
                            .property_type
                        )}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Ambientes
                      </span>

                      <strong>
                        {owner.rooms ||
                          "—"}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Precio
                      </span>

                      <strong>
                        {owner.price ||
                          money(
                            owner
                              .price_number
                          )}
                      </strong>
                    </div>

                    <div className="mv-info">
                      <span>
                        Disponibilidad
                      </span>

                      <strong>
                        {humanize(
                          owner
                            .availability
                        )}
                      </strong>
                    </div>
                  </div>
                )}
              </article>
            </section>

            <section className="mv-section">
              <div className="mv-section-heading">
                <div>
                  <span className="mv-section-kicker">
                    COMPATIBILIDADES
                  </span>

                  <h2>
                    Mis matches
                  </h2>
                </div>

                <p>
                  Acá aparecen las compatibilidades nuevas
                  y las respuestas pendientes.
                </p>
              </div>

              {data
                .matches
                .length >
              0 ? (
                <div className="mv-grid">
                  {data
                    .matches
                    .map(
                      item => (
                        <MatchCard
                          key={
                            item.id
                          }
                          item={
                            item
                          }
                        />
                      )
                    )}
                </div>
              ) : (
                <div className="mv-empty">
                  Todavía no tenés nuevos matches.
                  Cuando aparezca una compatibilidad,
                  te la vamos a mostrar acá y te
                  avisaremos por notificación.
                </div>
              )}
            </section>

            <section className="mv-section">
              <div className="mv-section-heading">
                <div>
                  <span className="mv-section-kicker">
                    EN CURSO
                  </span>

                  <h2>
                    Mis operaciones
                  </h2>
                </div>

                <p>
                  Todo lo que ya pasó del match
                  y requiere seguimiento queda
                  <br />
                  acá.
                </p>
              </div>

              {data
                .operations
                .length >
              0 ? (
                <div className="mv-grid">
                  {data
                    .operations
                    .map(
                      item => (
                        <MatchCard
                          key={
                            item.id
                          }
                          item={
                            item
                          }
                        />
                      )
                    )}
                </div>
              ) : (
                <div className="mv-empty">
                  No tenés operaciones activas.
                  Cuando las dos partes quieran avanzar,
                  esa operación va a aparecer acá.
                </div>
              )}
            </section>

          </div>
        </main>
      </div>
    </>
  )
}
