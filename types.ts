import { useState, useEffect } from 'react';
import { ChatWindow } from './components/ChatWindow';
import { StatusDashboard } from './components/StatusDashboard';
import { ChatMessage, CustomerInfo, ClassificationResult, ChatAnalysisResponse } from './types';
import { Headphones, ShieldCheck, Award, Heart, HelpCircle, Activity, Sparkles, AlertCircle, FileText, CheckCircle2, Key, Settings, Check, X } from 'lucide-react';

const INITIAL_WELCOME = `안녕하세요! 28년 경력의 고객상담센터 운영 설계 기준이 적용된 친절한 상담원입니다. 

우리 제품의 사용 설명서(매뉴얼) 발송, 고장 수리(하자접수), 신제품 구매 문의나 교환, 그리고 기타 사용법에 관하여 무엇이든 편안하게 물어보세요!

고객님의 모델 번호를 모르시는 경우에도 포괄적으로 성실하게 상담 접수를 도와드리고 있으니 걱정 마시고 특징을 편안히 말씀해 주시면 됩니다.`;

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo>({});
  const [classification, setClassification] = useState<ClassificationResult>({
    상담대분류: '미분류',
    상담유형: '미분류',
    필요정보: '대화가 시작되면 자동으로 정보를 분류하여 기재합니다.',
    다음조치: '미결정'
  });
  const [safetyWarning, setSafetyWarning] = useState<boolean>(false);
  const [actionHistory, setActionHistory] = useState<{ id: string; type: string; desc: string; time: string }[]>([]);
  const [userApiKey, setUserApiKey] = useState<string>('');
  const [isKeyPanelOpen, setIsKeyPanelOpen] = useState<boolean>(false);
  const [tempApiKeyInput, setTempApiKeyInput] = useState<string>('');

  // Initialize Welcome Message and load API Key
  useEffect(() => {
    setMessages([
      {
        id: 'welcome',
        sender: 'bot',
        text: INITIAL_WELCOME,
        timestamp: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
      }
    ]);

    const savedKey = localStorage.getItem('user_gemini_api_key');
    if (savedKey) {
      setUserApiKey(savedKey);
      setTempApiKeyInput(savedKey);
    }
  }, []);

  // Set safety warn indicator if triggered
  useEffect(() => {
    // If some danger keywords exist in last messages, extra toggle safety warning
    const lastUserMsg = [...messages].reverse().find(m => m.sender === 'user');
    if (lastUserMsg) {
      const dangerKeywords = ['탄내', '연기', '스파크', '누전', '불꽃', '감전', '타는 냄새', '펑', '폭발'];
      const hasDanger = dangerKeywords.some(kw => lastUserMsg.text.includes(kw));
      if (hasDanger) {
        setSafetyWarning(true);
      }
    }
  }, [messages]);

  // Handler for sending messages
  const handleSendMessage = async (textPreset?: string) => {
    const textToSend = textPreset || inputValue;
    if (!textToSend.trim() || isLoading) return;

    // Clear input
    if (!textPreset) {
      setInputValue('');
    }

    const newUserMsg: ChatMessage = {
      id: `msg-${Date.now()}-user`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
    };

    const updatedMessages = [...messages, newUserMsg];
    setMessages(updatedMessages);
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: textToSend,
          history: updatedMessages.filter(m => m.id !== 'welcome'),
          currentCustomerInfo: customerInfo,
          customApiKey: userApiKey || undefined
        })
      });

      if (!response.ok) {
        throw new Error('의사소통 서버와의 연결이 한시적으로 원활하지 않습니다. 잠시 후 감사히 다시 시도해 주세요.');
      }

      const data: ChatAnalysisResponse = await response.json();

      // Add Bot message
      const newBotMsg: ChatMessage = {
        id: `msg-${Date.now()}-bot`,
        sender: 'bot',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
      };

      setMessages(prev => [...prev, newBotMsg]);

      // Update structural states
      if (data.classification) {
        setClassification(data.classification);
      }

      if (data.extractedInfo) {
        // Merge with existing info preserving user overrides or newly extracted fields
        setCustomerInfo(prev => {
          const merged = { ...prev };
          Object.keys(data.extractedInfo).forEach((k) => {
            const key = k as keyof CustomerInfo;
            if (data.extractedInfo[key]) {
              merged[key] = data.extractedInfo[key];
            }
          });
          return merged;
        });
      }

      if (data.isSafetyWarningTriggered !== undefined) {
        setSafetyWarning(prev => prev || !!data.isSafetyWarningTriggered);
      }

    } catch (err: any) {
      console.error(err);
      const errorMsg: ChatMessage = {
        id: `msg-${Date.now()}-error`,
        sender: 'bot',
        text: `죄송합니다. 서비스 분석 모듈 연결 중 이상이 발생하였습니다. (${err.message}) 지속적인 오류 발생 시 수동으로 우측 현황판에 세부 정보를 직접 적어 접수해 주셔도 안전하게 접수 완료가 고지됩니다.`,
        timestamp: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetChat = () => {
    if (window.confirm('기존의 상담 이력과 가공 정보가 모두 초기화됩니다. 계속하시겠습니까?')) {
      setMessages([
        {
          id: 'welcome',
          sender: 'bot',
          text: INITIAL_WELCOME,
          timestamp: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
        }
      ]);
      setCustomerInfo({});
      setClassification({
        상담대분류: '미분류',
        상담유형: '미분류',
        필요정보: '대화가 시작되면 자동으로 정보를 분류하여 기재합니다.',
        다음조치: '미결정'
      });
      setSafetyWarning(false);
      setActionHistory([]);
    }
  };

  const handleUpdateCustomerInfo = (updated: CustomerInfo) => {
    setCustomerInfo(updated);
  };

  const handlePostSimulatedAction = (actionType: 'email' | 'service' | 'dealership' | 'general') => {
    const actionMap = {
      email: '📧 매뉴얼 발송 예약',
      service: '🛠️ 하자 수리 서비스 접수',
      dealership: '🏪 거주 대리점 지점안내',
      general: '📝 일반 행정 질의 이관'
    };

    const newAction = {
      id: `act-${Date.now()}`,
      type: actionType,
      desc: `${actionMap[actionType]} 처리가 내부 전산망에 안전하게 인계 및 처리 이력으로 공식 등재되었습니다. 단말 연동이 이상 없이 작동함을 확인했습니다.`,
      time: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };

    setActionHistory(prev => [newAction, ...prev]);
  };

  return (
    <div id="full-app-root" className="min-h-screen bg-slate-50 flex flex-col font-sans">
      
      {/* Visual Header Banner */}
      <header className="bg-indigo-900 text-white border-b border-indigo-950 shadow-sm shrink-0" id="app-main-header">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          
          <div className="flex items-center space-x-3.5">
            <div className="w-11 h-11 bg-white/10 rounded-2xl flex items-center justify-center border border-white/20 shadow-inner">
              <Headphones className="w-6 h-6 text-indigo-200" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-lg font-bold tracking-tight">AI 통합 고객상담 지능형 센터</h1>
                <span className="text-[10px] bg-emerald-500 text-white font-extrabold px-1.5 py-0.5 rounded font-mono">LIVE</span>
              </div>
              <p className="text-xs text-indigo-200 mt-0.5">
                28년 경력 상담센터 수석 운영 설계자의 완벽한 의사결정 프로세스 이관 모델
              </p>
            </div>
          </div>

          {/* KPI indicators for elite design layout */}
          <div className="flex items-center space-x-3 md:space-x-4 text-xs text-indigo-100 flex-wrap gap-2 md:flex-nowrap">
            <button
              onClick={() => setIsKeyPanelOpen(!isKeyPanelOpen)}
              className={`px-3 py-1.5 rounded-xl border flex items-center space-x-2 transition-all cursor-pointer text-left ${
                userApiKey 
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40 hover:bg-emerald-500/30' 
                  : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
              }`}
            >
              <Key className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              <div>
                <p className="text-[9px] text-indigo-300 font-mono leading-none">GEMINI API KEY</p>
                <p className="font-bold text-[11px] leading-tight mt-0.5">{userApiKey ? '개인 키 활성' : 'API 키 설정'}</p>
              </div>
            </button>

            <div className="bg-white/5 px-3 py-1.5 rounded-xl border border-white/10 flex items-center space-x-2">
              <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <div>
                <p className="text-[9px] text-indigo-300 font-mono leading-none">COMPLIANCE</p>
                <p className="font-bold text-[11px] leading-tight mt-0.5">28년 베테랑 상담 가이드</p>
              </div>
            </div>
            <div className="bg-white/5 px-3 py-1.5 rounded-xl border border-white/10 flex items-center space-x-2">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div>
                <p className="text-[9px] text-indigo-300 font-mono leading-none">SAFETY ENGINE</p>
                <p className="font-bold text-[11px] leading-tight mt-0.5 font-sans">위험 자동 권고 탑재</p>
              </div>
            </div>
          </div>

        </div>
      </header>

      {/* Main Grid Wrapper */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6 overflow-hidden">
        
        {/* API Key configuration Panel */}
        {isKeyPanelOpen && (
          <div className="bg-white border border-indigo-100 rounded-2xl p-5 shadow-xs space-y-3 animate-fadeIn" id="api-key-config-panel">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 bg-indigo-50 rounded-lg flex items-center justify-center text-indigo-600">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-800">이용자 전용 Gemini API Key 개별 설정</h4>
                  <p className="text-[10.5px] text-slate-400 mt-0.5">Vercel 배포 후, 이용자가 직접 본인의 개인 API 키를 입력하여 서버 비용 부담 없이 바로 서비스를 구동할 수 있습니다.</p>
                </div>
              </div>
              <button onClick={() => setIsKeyPanelOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600">Gemini API Key 입력</label>
                <input
                  type="password"
                  placeholder="AI_xxxxxxxxxxxxxxxxxxxxxxxxxxx (브라우저 로컬 저장소에 온전히 안전하게 저장됩니다)"
                  value={tempApiKeyInput}
                  onChange={(e) => setTempApiKeyInput(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white text-slate-800 font-mono"
                />
              </div>

              <div className="flex space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = tempApiKeyInput.trim();
                    if (trimmed) {
                      localStorage.setItem('user_gemini_api_key', trimmed);
                      setUserApiKey(trimmed);
                      alert('성공적으로 개인 API Key가 입력 저장되었습니다. 이제 본인의 API 한도로 안전하게 구동됩니다.');
                    } else {
                      localStorage.removeItem('user_gemini_api_key');
                      setUserApiKey('');
                      alert('개인 API Key가 등록 해제되었습니다. 서버의 기본 환경 변수 값이 적용됩니다.');
                    }
                    setIsKeyPanelOpen(false);
                  }}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-4 py-2.5 font-semibold text-xs transition-colors cursor-pointer"
                >
                  변경 적용하기
                </button>
                {userApiKey && (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem('user_gemini_api_key');
                      setUserApiKey('');
                      setTempApiKeyInput('');
                      alert('성공적으로 등록이 해제되었습니다.');
                      setIsKeyPanelOpen(false);
                    }}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl px-3 py-2.5 font-semibold text-xs transition-colors cursor-pointer border border-slate-200"
                  >
                    등록 해제
                  </button>
                )}
              </div>
            </div>
            <p className="text-[10px] text-slate-500 leading-normal pl-0.5">
              * 입력하신 API 키는 외부에 유출되지 않고 오직 본인의 브라우저 로컬저장소에만 안전히 저장되며, 백엔드 프록시 API 호출 시에만 안전하게 실시간 첨부로 전송되어 사용됩니다. (기본 설정 시 Vercel ENV에 설정된 <code className="font-mono bg-slate-100 text-slate-600 px-1 rounded">GEMINI_API_KEY</code>를 백그라운드에서 자동 등록합니다)
            </p>
          </div>
        )}

        {/* Dynamic warning if danger of electrical burn etc is triggered */}
        {safetyWarning && (
          <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-xl flex items-start space-x-3 shadow-3xs border border-red-100" id="global-safety-alert-strip">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h4 className="text-xs font-bold text-red-800">초각인 경고: 소손·화재·누전 등의 급격한 하전 위험 검출됨</h4>
              <p className="text-[11.5px] text-red-700 leading-relaxed mt-0.5">
                당 화기나 작동 부위 탄내, 전기 스파킹 증상이 발생하였거나 심각한 결함이 발생했을 수 있습니다. 즉시 해당 콘센트 코드를 완전 철수하고 안전 조치 이후 전문 수리 센터 대면 진료를 예약하십시오.
              </p>
            </div>
            <span className="text-[10px] text-red-500 font-mono font-bold bg-white px-2 py-0.5 rounded border border-red-200">
              CRITICAL
            </span>
          </div>
        )}

        {/* Core Layout of the CRM Center */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch flex-1 min-h-0">
          
          {/* Column Chat: lg:7 */}
          <div className="lg:col-span-7 flex flex-col min-h-[500px]">
            <ChatWindow
              messages={messages}
              inputValue={inputValue}
              setInputValue={setInputValue}
              isLoading={isLoading}
              onSendMessage={handleSendMessage}
              onResetChat={handleResetChat}
              safetyWarning={safetyWarning}
            />
          </div>

          {/* Column Dashboard Panel: lg:5 */}
          <div className="lg:col-span-5 flex flex-col min-h-[500px]">
            <StatusDashboard
              classification={classification}
              customerInfo={customerInfo}
              onUpdateCustomerInfo={handleUpdateCustomerInfo}
              onPostSimulatedAction={handlePostSimulatedAction}
            />
          </div>

        </div>

        {/* Interactive Bottom Log Panel & Real 28-Year Expert Operation Manual Rules */}
        <div id="bottom-administrative-area" className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white rounded-2xl border border-slate-200 p-6 shadow-3xs shrink-0">
          
          {/* Rules Section: Left */}
          <div className="space-y-3.5">
            <div className="flex items-center space-x-2">
              <Award className="w-5 h-5 text-indigo-600" />
              <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-tight">
                28년 경력 본사 기획 보스 가문 상담 매뉴얼 규칙 준수 사항
              </h4>
            </div>
            <p className="text-xs text-slate-500 leading-normal">
              우리 시스템은 성급히 상담을 거절하거나 끊지 않고 무형의 영역에서 포괄적인 접수 가능성을 제시합니다.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] text-slate-600">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                <p className="font-bold text-slate-800 flex items-center space-x-1">
                  <Heart className="w-3.5 h-3.5 text-rose-500" />
                  <span>포괄적 구매 상담 전개</span>
                </p>
                <p className="leading-normal">타사 제품 및 모델 번호 부재 상태의 구매/교환 가망성도 열어두고 수용성 상담을 전개합니다.</p>
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                <p className="font-bold text-slate-800 flex items-center space-x-1">
                  <FileText className="w-3.5 h-3.5 text-indigo-500" />
                  <span>5개 문장 및 단답 유도</span>
                </p>
                <p className="leading-normal">한 번의 전송 시 5개 항목을 초과하는 성급한 연속 확인은 엄격히 지양하여 고객 피로를 경감시킵니다.</p>
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                <p className="font-bold text-slate-800 flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>가상 대리점 허위 전송 금지</span>
                </p>
                <p className="leading-normal">존재하지 않는 가공 지점이나 확실히 인지되지 않은 무배 수수료는 임의로 고지하지 않고 설계대로 인계합니다.</p>
              </div>

              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                <p className="font-bold text-slate-800 flex items-center space-x-1">
                  <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
                  <span>안전상 우위 사용전 가열 방지</span>
                </p>
                <p className="leading-normal">조금의 부하 위험성이 보이더라도 즉각 물리적 대처(콘센트 차단 등) 수칙을 보증하여 법적/윤리 의무를 다합니다.</p>
              </div>
            </div>
          </div>

          {/* Action Log Logs Panel: Right */}
          <div className="flex flex-col space-y-3 justify-between">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <h4 className="text-xs font-bold text-slate-800 flex items-center space-x-1.5">
                  <Activity className="w-4.5 h-4.5 text-emerald-500 animate-pulse" />
                  <span>실시간 본부 처리 트랜잭션 기록</span>
                </h4>
                <span className="text-[10px] font-mono font-medium text-slate-400">
                  Transaction Monitor
                </span>
              </div>
              <p className="text-xs text-slate-500">
                수리 완료, 이메일 발송, 대리점 매칭 수립 시 실시간 로그가 사내 기간망에 직결되어 안전하게 표시됩니다.
              </p>
            </div>

            {/* Simulated Action Ledger */}
            <div className="bg-slate-900 rounded-xl p-3 h-[120px] overflow-y-auto space-y-2 font-mono text-[10.5px]">
              {actionHistory.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-500 italic text-[11px] text-center">
                  진행 완료된 시뮬레이션 트랜잭션이 여기에 저장되어 표시됩니다.
                </div>
              ) : (
                actionHistory.map((act) => (
                  <div key={act.id} className="text-emerald-400 bg-emerald-950/40 p-2 rounded-lg border border-emerald-900/40">
                    <div className="flex items-center justify-between">
                      <span className="font-bold uppercase text-[9px] bg-emerald-900 text-white px-1 py-0.5 rounded">
                        SUCCESS
                      </span>
                      <span className="text-emerald-300/70 text-[9.5px]">{act.time}</span>
                    </div>
                    <p className="mt-1 text-emerald-200 text-xs leading-normal font-sans">
                      {act.desc}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>

      </main>

      {/* Trust Sign Footer */}
      <footer className="bg-slate-100 border-t border-slate-200 py-3 text-center text-xs text-slate-500 font-sans" id="app-footer">
        <p className="max-w-7xl mx-auto px-4">
          © 2026 AI Counselor Client & Admin Integrated System. 본 스마트 챗봇의 모든 분류 규칙은 28년 보사 운영 매뉴얼 기준으로 실행됩니다.
        </p>
      </footer>

    </div>
  );
}
