import { NextResponse } from "next/server"
import https from "https"

export const dynamic = "force-dynamic"

const INVICTUS_API_BASE_URL = "https://api.invictuspay.com.br/api/public/v1"

// Função que usa https nativo do Node.js
function httpsRequest(url: string): Promise<{ status: number; data: unknown; error?: string }> {
  return new Promise((resolve) => {
    const urlObj = new URL(url)

    const options = {
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "InvictusPay-Integration/1.0",
      },
      timeout: 15000,
    }

    const req = https.request(options, (res) => {
      let body = ""

      res.on("data", (chunk) => {
        body += chunk.toString()
      })

      res.on("end", () => {
        try {
          const data = JSON.parse(body)
          resolve({
            status: res.statusCode || 0,
            data,
          })
        } catch {
          resolve({
            status: res.statusCode || 0,
            data: { raw: body.substring(0, 500) },
            error: "Resposta não é JSON válido",
          })
        }
      })
    })

    req.on("error", (error) => {
      resolve({
        status: 0,
        data: null,
        error: `Erro de conexão: ${error.message}`,
      })
    })

    req.on("timeout", () => {
      req.destroy()
      resolve({
        status: 0,
        data: null,
        error: "Timeout - API demorou mais de 15 segundos",
      })
    })

    req.end()
  })
}

export async function GET() {
  const apiToken = process.env.INVICTUS_PAY_API_TOKEN
  const offerHash = process.env.INVICTUS_PAY_OFFER_HASH

  // Check environment variables
  if (!apiToken) {
    return NextResponse.json({
      success: false,
      error: "INVICTUS_PAY_API_TOKEN não configurado",
      hasToken: false,
      hasOfferHash: !!offerHash,
    })
  }

  if (!offerHash) {
    return NextResponse.json({
      success: false,
      error: "INVICTUS_PAY_OFFER_HASH não configurado",
      hasToken: true,
      hasOfferHash: false,
    })
  }

  // Test API connection using native https
  const url = `${INVICTUS_API_BASE_URL}/transactions?api_token=${apiToken}&limit=1`
  const result = await httpsRequest(url)

  if (result.error) {
    return NextResponse.json({
      success: false,
      error: result.error,
      method: "https-native",
      hasToken: true,
      hasOfferHash: true,
    })
  }

  const isSuccess = result.status >= 200 && result.status < 300

  return NextResponse.json({
    success: isSuccess,
    status: result.status,
    method: "https-native",
    hasToken: true,
    hasOfferHash: true,
    tokenPreview: `${apiToken.substring(0, 5)}...${apiToken.substring(apiToken.length - 5)}`,
    offerHash: offerHash,
    apiResponse: result.data,
  })
}
