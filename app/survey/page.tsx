import { connection } from "next/server";
import SurveyForm from "./SurveyForm";

export const instant = false;

export default async function SurveyPage({
  searchParams,
}: {
  searchParams: Promise<{
    regionId?: string;
    regionName?: string;
    branchId?: string;
    branchName?: string;
  }>;
}) {
  await connection();
  const { regionId, regionName, branchId, branchName } = await searchParams;
  return (
    <SurveyForm
      initialRegionId={regionId ?? null}
      initialRegionName={regionName ?? null}
      initialBranchId={branchId ?? null}
      initialBranchName={branchName ?? null}
    />
  );
}
