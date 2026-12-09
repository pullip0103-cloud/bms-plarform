import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { Timestamp } from "firebase-admin/firestore";
import type { SurveyRole } from "@/lib/surveyQuestions";

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const role = body?.role as SurveyRole | undefined;

  if (role !== "지역본부" && role !== "지점/대리점") {
    return NextResponse.json({ error: "ROLE_REQUIRED" }, { status: 400 });
  }

  const docRef = await adminDb.collection("surveyResponses").add({
    role,
    q2Pain: asStringArray(body?.q2Pain),
    q2PainOther: (body?.q2PainOther as string | undefined)?.trim() || null,
    q3Pain: asStringArray(body?.q3Pain),
    q3PainOther: (body?.q3PainOther as string | undefined)?.trim() || null,
    q4Pros: asStringArray(body?.q4Pros),
    q4ProsOther: (body?.q4ProsOther as string | undefined)?.trim() || null,
    q5Pros: asStringArray(body?.q5Pros),
    q5ProsOther: (body?.q5ProsOther as string | undefined)?.trim() || null,
    q6Improvement: (body?.q6Improvement as string | undefined)?.trim() || null,
    createdAt: Timestamp.now(),
  });

  return NextResponse.json({ ok: true, id: docRef.id });
}
