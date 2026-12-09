import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const firmsKeyConfigured = Boolean(process.env.FIRMS_MAP_KEY?.trim());
  const cartoKeyConfigured = Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim());
  const geminiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const longdoKeyConfigured = Boolean(process.env.LONGDO_MAP_API_KEY?.trim());
  const mapboxKeyConfigured = Boolean(process.env.MAPBOX_ACCESS_TOKEN?.trim());

  return NextResponse.json(
    {
      ok: true,
      firmsKeyConfigured,
      cartoKeyConfigured,
      geminiKeyConfigured,
      longdoKeyConfigured,
      mapboxKeyConfigured,
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
