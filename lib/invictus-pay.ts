// Invictus Pay API Integration
// Documentação: https://api.invictuspay.com.br

import https from "https"

const INVICTUS_API_BASE_URL = "https://api.invictuspay.com.br/api/public/v1"

// Interfaces
export interface InvictusCustomer {
  name: string
  email: string
  phone_number: string
  document: string // CPF
  street_name?: string
  number?: string
  complement?: string
  neighborhood?: string
  city?: string
  state?: string
  zip_code?: string
}

export interface InvictusCartItem {
  product_hash: string
  title: string
  cover?: string | null
  price: number // em centavos
  quantity: number
  operation_type: number
  tangible: boolean
}

export interface InvictusTracking {
  src?: string
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_term?: string
  utm_content?: string
}

export interface InvictusCard {
  number: string
  holder_name: string
  exp_month: number
  exp_year: number
  cvv: string
}

export interface InvictusCreateTransactionRequest {
  amount: number // em centavos
  offer_hash: string
  payment_method: "pix" | "credit_card" | "billet"
  customer: InvictusCustomer
  cart: InvictusCartItem[]
  card?: InvictusCard
  installments?: number
  expire_in_days?: number
  transaction_origin?: string
  tracking?: InvictusTracking
  postback_url?: string
}

export interface InvictusPixData {
  qr_code?: string
  qr_code_base64?: string
  pix_key?: string
  expires_at?: string
}

export interface InvictusTransaction {
  hash: string
  status: "pending" | "paid" | "canceled" | "refunded"
  amount: number
  payment_method: string
  pix?: InvictusPixData
  created_at: string
  paid_at?: string | null
  customer?: InvictusCustomer
}

export interface InvictusCreateTransactionResponse {
  success: boolean
  data?: InvictusTransaction
  message?: string
  errors?: Record<string, string[]>
}

export interface InvictusGetTransactionResponse {
  success: boolean
  data?: InvictusTransaction
  message?: string
}

export interface InvictusWebhookPayload {
  transaction_hash: string
  status: "pending" | "paid" | "canceled" | "refunded"
  amount: number
  payment_method: string
  paid_at?: string | null
}

// Função para obter o token da API
function getApiToken(): string {
  const token = process.env.INVICTUS_PAY_API_TOKEN
  if (!token) {
    throw new Error("INVICTUS_PAY_API_TOKEN não configurado")
  }
  return token
}

// Função para obter o offer_hash padrão
function getOfferHash(): string {
  const hash = process.env.INVICTUS_PAY_OFFER_HASH
  if (!hash) {
    throw new Error("INVICTUS_PAY_OFFER_HASH não configurado")
  }
  return hash
}

// Função robusta usando https nativo do Node.js (mais confiável em serverless)
async function robustFetch(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string }
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  return new Promise((resolve) => {
    const urlObj = new URL(url)

    const reqOptions: https.RequestOptions = {
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "InvictusPay-Integration/1.0",
        ...options.headers,
      },
      timeout: 30000,
    }

    const req = https.request(reqOptions, (res) => {
      let body = ""

      res.on("data", (chunk) => {
        body += chunk.toString()
      })

      res.on("end", () => {
        const statusCode = res.statusCode || 0
        try {
          const data = JSON.parse(body)
          resolve({
            ok: statusCode >= 200 && statusCode < 300,
            status: statusCode,
            data,
          })
        } catch {
          resolve({
            ok: false,
            status: statusCode,
            data: { raw: body.substring(0, 1000) },
            error: "Invalid JSON response",
          })
        }
      })
    })

    req.on("error", (error) => {
      console.error("[Invictus Pay] HTTPS error:", error.message)
      resolve({
        ok: false,
        status: 0,
        data: null,
        error: `Erro de conexão: ${error.message}`,
      })
    })

    req.on("timeout", () => {
      req.destroy()
      resolve({
        ok: false,
        status: 0,
        data: null,
        error: "Request timeout (30s)",
      })
    })

    if (options.body) {
      req.write(options.body)
    }

    req.end()
  })
}

// Função para criar uma transação PIX
export async function createPixTransaction(
  customer: {
    name: string
    email: string
    phone: string
    cpf: string
    address?: {
      street?: string
      number?: string
      complement?: string
      neighborhood?: string
      city?: string
      state?: string
      cep?: string
    }
  },
  items: Array<{
    id: string
    name: string
    price: number // em reais
    quantity: number
  }>,
  totalInCents: number,
  tracking?: InvictusTracking,
  postbackUrl?: string
): Promise<InvictusCreateTransactionResponse> {
  const apiToken = getApiToken()
  const offerHash = getOfferHash()

  const requestBody: InvictusCreateTransactionRequest = {
    amount: totalInCents,
    offer_hash: offerHash,
    payment_method: "pix",
    customer: {
      name: customer.name,
      email: customer.email,
      phone_number: customer.phone.replace(/\D/g, ""),
      document: customer.cpf.replace(/\D/g, ""),
      street_name: customer.address?.street,
      number: customer.address?.number,
      complement: customer.address?.complement,
      neighborhood: customer.address?.neighborhood,
      city: customer.address?.city,
      state: customer.address?.state,
      zip_code: customer.address?.cep?.replace(/\D/g, ""),
    },
    cart: items.map((item) => ({
      product_hash: offerHash, // usar o offer_hash como product_hash
      title: item.name,
      cover: null,
      price: Math.round(item.price * 100),
      quantity: item.quantity,
      operation_type: 1,
      tangible: true,
    })),
    expire_in_days: 1,
    transaction_origin: "api",
    tracking: tracking,
    postback_url: postbackUrl,
  }

  console.log("[Invictus Pay] Criando transação PIX...")
  console.log("[Invictus Pay] Request body:", JSON.stringify(requestBody, null, 2))

  const url = `${INVICTUS_API_BASE_URL}/transactions?api_token=${apiToken}`
  
  const result = await robustFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: JSON.stringify(requestBody),
  })

  console.log("[Invictus Pay] Response:", JSON.stringify(result, null, 2))

  if (result.error) {
    return {
      success: false,
      message: `Erro de conexão: ${result.error}`,
    }
  }

  if (!result.ok) {
    const data = result.data as any
    return {
      success: false,
      message: data?.message || `Erro ${result.status}`,
      errors: data?.errors,
    }
  }

  const data = result.data as any
  return {
    success: true,
    data: data?.data || data,
  }
}

// Função para consultar status de uma transação
export async function getTransactionStatus(transactionHash: string): Promise<InvictusGetTransactionResponse> {
  const apiToken = getApiToken()

  console.log("[Invictus Pay] Consultando transação:", transactionHash)

  const url = `${INVICTUS_API_BASE_URL}/transactions/${transactionHash}?api_token=${apiToken}`
  
  const result = await robustFetch(url, {
    method: "GET",
    headers: {
      "Accept": "application/json",
    },
  })

  console.log("[Invictus Pay] Status response:", JSON.stringify(result, null, 2))

  if (result.error) {
    return {
      success: false,
      message: `Erro de conexão: ${result.error}`,
    }
  }

  if (!result.ok) {
    const data = result.data as any
    return {
      success: false,
      message: data?.message || `Erro ${result.status}`,
    }
  }

  const data = result.data as any
  return {
    success: true,
    data: data?.data || data,
  }
}

// Função para listar transações
export async function listTransactions(
  page: number = 1,
  limit: number = 15,
  status?: string
): Promise<{ success: boolean; data?: InvictusTransaction[]; message?: string }> {
  const apiToken = getApiToken()

  let url = `${INVICTUS_API_BASE_URL}/transactions?api_token=${apiToken}&page=${page}&limit=${limit}`

  if (status) {
    url += `&status=${status}`
  }

  const result = await robustFetch(url, {
    method: "GET",
    headers: {
      "Accept": "application/json",
    },
  })

  if (result.error) {
    return {
      success: false,
      message: `Erro de conexão: ${result.error}`,
    }
  }

  if (!result.ok) {
    const data = result.data as any
    return {
      success: false,
      message: data?.message || `Erro ${result.status}`,
    }
  }

  const data = result.data as any
  return {
    success: true,
    data: data?.data || data,
  }
}

// Mapear status da Invictus Pay para status interno
export function mapInvictusStatus(status: string): "pending" | "paid" | "canceled" | "refunded" {
  switch (status) {
    case "paid":
    case "approved":
      return "paid"
    case "canceled":
    case "cancelled":
    case "refused":
      return "canceled"
    case "refunded":
      return "refunded"
    case "pending":
    case "waiting_payment":
    default:
      return "pending"
  }
}

// Mapear status para UTMify
export function mapInvictusStatusToUtmfy(
  status: string
): "waiting_payment" | "paid" | "refused" | "refunded" | "chargedback" {
  switch (status) {
    case "paid":
    case "approved":
      return "paid"
    case "canceled":
    case "cancelled":
    case "refused":
      return "refused"
    case "refunded":
      return "refunded"
    case "chargeback":
      return "chargedback"
    case "pending":
    case "waiting_payment":
    default:
      return "waiting_payment"
  }
}
