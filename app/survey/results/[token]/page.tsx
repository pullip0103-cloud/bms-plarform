import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SURVEY_RESULTS_TOKEN } from "@/lib/surveyResultsToken";
import SurveyResultsBoard from "./SurveyResultsBoard";

export const instant = false;

export default async function SurveyResultsPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  if (token !== SURVEY_RESULTS_TOKEN) notFound();

  return <SurveyResultsBoard token={token} />;
}
