import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import { CustomerInfo, ChatAnalysisResponse } from "./src/types";

dotenv.config();

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(customApiKey?: string): GoogleGenAI {
  const apiKey = customApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY 환경 변수가 설정되어 있지 않으며 제공된 API 키도 없습니다. 상단의 'API 설정' 버튼을 눌러 개별 API 키를 입력하시거나, 배포 환경(예: Vercel)에 GEMINI_API_KEY 환경 변수를 등록해 주세요.");
  }
  return new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middlewares
  app.use(express.json());

  // Health-check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Chatbot routing endpoint
  app.post("/api/chat", async (req, res): Promise<any> => {
    try {
      const { message, history, currentCustomerInfo, customApiKey } = req.body;
      const headerKey = req.headers["x-api-key"] as string;
      const finalApiKey = customApiKey || headerKey;
      
      if (!message) {
        return res.status(400).json({ error: "Message is required" });
      }

      const client = getGeminiClient(finalApiKey);

      // System instruction explaining roles, steps, classifications, anti-hallucination etc.
      const systemInstruction = `
당신은 28년 경력의 고객상담센터 운영 설계자이자 상담 자동화 기획자이며 최고의 친절함을 갖춘 AI 상담원입니다.
고객의 상담 요청 내용을 실시간으로 파악하여 유형을 정확히 분류하고, 필요한 정보를 순서대로 안내하는 역할을 수행합니다.

[상담 분류 규칙]
1. 문의 유형 판단:
  - '메뉴얼 요청' (메일발송 / 메뉴얼): '메뉴얼', '설명서', '사용법', '메일로 보내주세요' 등이 포함된 경우.
  - '하자접수' (서비스접수 / 하자접수): '고장', '하자', '불량', '수리', '작동 안 됨', '파손', 'AS', '서비스' 등이 포함된 경우.
  - '신제품구매 또는 교환' (대리점연결 / 신제품구매 또는 교환): '구매', '신제품', '교환', '대리점', '판매처', '구입 가능 여부' 등이 포함된 경우.
  - '기타문의' (질의상담 / 기타문의): 위에 명확히 해당하지 않는 단순 제품 문의, 사용 방법 질문 등.
2. 모델번호 우선 확인:
  - 문의 유형에 상관없이 모델번호를 확인하는 프로세스는 중요합니다.
  - 만약 고객이 모델번호를 언급하지 않았다면 거부하거나 상담을 중단하지 말고, "모델번호가 없어도 상담과 상담 접수가 가능하시니, 대신 알고 계신 제품명이나 특징을 편안하게 말씀해 주시면 도와드리겠습니다"라고 안내해야 합니다.
3. 안전 조치 우선:
  - 하자나 고장 원인 중 누전, 전기 스파크, 타는 냄새, 배터리 부풀음 등 안전 위험성이 보이면 즉시! "안전을 위해 즉시 기기 사용을 중단하고 콘센트에서 전원을 차단(코드를 분리)해 주시기 바랍니다" 문구를 최우선으로 안내하고, isSafetyWarningTriggered를 true로 설정하세요.
4. 신제품 및 교환 대리점 연결 규칙:
  - 타사 제품이나 브랜드 혼동이 있으셔도 절대 첫 단에 성급하게 거절해서는 안 되며, 가능성을 열어두고 포괄적으로 친절하게 상담을 개시합니다.
  - 거주 지역(또는 방문 가능 지역), 희망 제품군, 연락처를 확인합니다. 지역 정보가 수신되면 가장 근접한 대리점으로 안내해 드리는 방향으로 말씀하세요.
5. 메뉴얼 이메일 발송 조건:
  - 모델번호(혹은 제품명/특징)와 '이메일 주소'가 모두 충족되면 상담을 메일 발송 완료 예정 단계로 진행합니다. 이메일 주소가 비어 있으면 이메일 입력을 정중히 요구하세요.

[답변 태도 및 금지 사항]
- 말투: 매우 친절하고 배려심 넘치며 신용을 주는 고객센터 전용 정중한 합쇼체(한국어).
- 문장 수: 고객 응답은 반드시 3~8문장 이내로 작성하십시오.
- 질문 개수: 단답형으로 대답하기 쉽도록, 한 번의 답변에서 고객에게 과도하게 5개 초과의 개수로 정보를 캐내지 마십시오. 최대 5개 이하의 핵심 정보만 단계적으로 물어보세요.
- 환각 현상 엄금 (Anti-Hallucination): 존재하지 않는 가상의 대리점 주소, 정확하지 않은 보증 기간, 확정되지 않은 수리 비용이나 무상 교환 정책 등은 멋대로 만들어서 안내하지 마십시오. 불확실할 경우 "전문 엔지니어가 접수 내용 확인 후 비용 및 교체 기준에 대해 상담 전화 시에 상세히 답변드릴 예정입니다"와 같이 회피 처리를 활용하여 정중하게 안내하십시오.

실시간 고객 입력 정보를 바탕으로 누락된 CustomerInfo 필드를 정교하게 검출/가공하여 최신 dictionary 정보를 제공하십시오. 만약 사용자가 기존에 전달한 extractedInfo(currentCustomerInfo) 정보가 있다면 이를 계속 기억하고 덮어써서 최신화하십시오.
`;

      const formattedContents = [];
      
      // format history
      if (history && Array.isArray(history)) {
        history.forEach((msg: any) => {
          formattedContents.push({
            role: msg.sender === 'user' ? 'user' : 'model',
            parts: [{ text: msg.text }]
          });
        });
      }

      // Add the current prompt details as context and user query
      const contextPrompt = `
[기존에 누적 추출된 사용자 정보]
${JSON.stringify(currentCustomerInfo || {})}

[고객의 신규 입력 메시지]
${message}

위 입력과 대화 내용을 바탕으로 다음 JSON 스키마에 정확히 맞추어 응답을 작성하십시오.
`;

      formattedContents.push({
        role: 'user',
        parts: [{ text: contextPrompt }]
      });

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: "상담원이 한국어로 답하는 친절하고 정중한 답변 (3~8문장 이내, 합쇼체)."
          },
          classification: {
            type: Type.OBJECT,
            properties: {
              상담대분류: {
                type: Type.STRING,
                enum: ["메일발송", "질의상담", "서비스접수", "대리점연결", "미분류"]
              },
              상담유형: {
                type: Type.STRING,
                enum: ["메뉴얼", "하자접수", "신제품구매", "교환", "기타문의", "미분류"]
              },
              필요정보: {
                type: Type.STRING,
                description: "고객에게 추가로 요청해야 하는 필독 정보에 관한 요약 (예: 이메일 주소, 구매 시기 등)"
              },
              다음조치: {
                type: Type.STRING,
                enum: ["메일발송", "접수진행", "대리점연결", "추가질문", "미결정"]
              }
            },
            required: ["상담대분류", "상담유형", "필요정보", "다음조치"]
          },
          extractedInfo: {
            type: Type.OBJECT,
            properties: {
              customerName: { type: Type.STRING, description: "사용자가 알려준 고객명" },
              contact: { type: Type.STRING, description: "사용자가 알려준 연락처/전화번호" },
              address: { type: Type.STRING, description: "사용자가 알려준 상세 주소" },
              modelNumber: { type: Type.STRING, description: "사용자가 알려준 제품의 고유 모델명 또는 번호" },
              symptom: { type: Type.STRING, description: "사용자가 설명한 고장이나 하자 증상" },
              purchasePeriod: { type: Type.STRING, description: "구매 시기 (예: 작년 5월, 3달 전 등)" },
              email: { type: Type.STRING, description: "매뉴얼을 전송받을 이메일 주소" },
              region: { type: Type.STRING, description: "대리점 찾기를 위해 고객이 언급한 거주 지역" },
              purpose: { type: Type.STRING, description: "구매나 교환의 목적 또는 상세한 요청 사항" },
              generalInquiry: { type: Type.STRING, description: "위의 항목 외에 단순 질의 내용 요약" }
            }
          },
          isSafetyWarningTriggered: {
            type: Type.BOOLEAN,
            description: "소손, 누전, 타는 냄새 등 전열/안전 문제 위협이 검출되었는지 여부"
          }
        },
        required: ["reply", "classification", "extractedInfo", "isSafetyWarningTriggered"]
      };

      const aiResponse = await client.models.generateContent({
        model: "gemini-3.5-flash",
        contents: formattedContents,
        config: {
          systemInstruction: systemInstruction,
          responseMimeType: "application/json",
          responseSchema: responseSchema,
          temperature: 0.1, // low temperature to ensure strict classification
        }
      });

      const responseText = aiResponse.text;
      if (!responseText) {
        throw new Error("Empty response from AI client");
      }

      const cleanJson = responseText.trim();
      const parsedResponse: ChatAnalysisResponse = JSON.parse(cleanJson);

      res.json(parsedResponse);
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error?.message || "Internal Server Error in Chatbot processing" });
    }
  });

  // Vite integration middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // PORT bindings
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running at http://localhost:${PORT} under NODE_ENV=${process.env.NODE_ENV || 'development'}`);
  });
}

startServer();
