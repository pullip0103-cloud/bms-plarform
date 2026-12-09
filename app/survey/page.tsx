import { connection } from "next/server";
import SurveyForm from "./SurveyForm";

export const instant = false;

export default async function SurveyPage() {
  await connection();
  return <SurveyForm />;
}
