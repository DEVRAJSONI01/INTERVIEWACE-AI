"use client";

import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { vapi } from "@/lib/vapi.sdk";
import { interviewer } from "@/constants";
import { createFeedback } from "@/lib/actions/general.action";

enum CallStatus {
  INACTIVE = "INACTIVE",
  CONNECTING = "CONNECTING",
  ACTIVE = "ACTIVE",
  FINISHED = "FINISHED",
}

interface SavedMessage {
  role: "user" | "system" | "assistant";
  content: string;
}

const isExpectedCallEndError = (error: unknown) => {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
      ? error
      : "";

  return (
    message.includes("Meeting ended due to ejection") ||
    message.includes("Meeting has ended")
  );
};

const Agent = ({
  userName,
  userId,
  interviewId,
  feedbackId,
  type,
  questions,
}: AgentProps) => {
  const router = useRouter();
  const [callStatus, setCallStatus] = useState<CallStatus>(CallStatus.INACTIVE);
  const [messages, setMessages] = useState<SavedMessage[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [lastMessage, setLastMessage] = useState<string>("");
  const [feedbackStatus, setFeedbackStatus] = useState<
    "idle" | "generating" | "error"
  >("idle");
  const messagesRef = useRef<SavedMessage[]>([]);
  const hasGeneratedFeedback = useRef(false);

  useEffect(() => {
    const originalConsoleError = console.error;

    const onCallStart = () => {
      setCallStatus(CallStatus.ACTIVE);
    };

    const onCallEnd = () => {
      setCallStatus(CallStatus.FINISHED);
    };

    const onMessage = (message: Message) => {
      if (message.type === "transcript" && message.transcriptType === "final") {
        const newMessage = { role: message.role, content: message.transcript };
        setMessages((prev) => [...prev, newMessage]);
      }
    };

    const onSpeechStart = () => {
      console.log("speech start");
      setIsSpeaking(true);
    };

    const onSpeechEnd = () => {
      console.log("speech end");
      setIsSpeaking(false);
    };

    const onError = (error: unknown) => {
      if (isExpectedCallEndError(error)) {
        setCallStatus(CallStatus.FINISHED);
        return;
      }

      console.log("Error:", error);
    };

    const onWindowError = (event: ErrorEvent) => {
      if (isExpectedCallEndError(event.error || event.message)) {
        event.preventDefault();
        setCallStatus(CallStatus.FINISHED);
      }
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isExpectedCallEndError(event.reason)) {
        event.preventDefault();
        setCallStatus(CallStatus.FINISHED);
      }
    };

    const filteredConsoleError = (...args: Parameters<typeof console.error>) => {
      if (args.some(isExpectedCallEndError)) {
        setCallStatus(CallStatus.FINISHED);
        return;
      }

      originalConsoleError(...args);
    };

    console.error = filteredConsoleError;

    vapi.on("call-start", onCallStart);
    vapi.on("call-end", onCallEnd);
    vapi.on("message", onMessage);
    vapi.on("speech-start", onSpeechStart);
    vapi.on("speech-end", onSpeechEnd);
    vapi.on("error", onError);
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      vapi.off("call-start", onCallStart);
      vapi.off("call-end", onCallEnd);
      vapi.off("message", onMessage);
      vapi.off("speech-start", onSpeechStart);
      vapi.off("speech-end", onSpeechEnd);
      vapi.off("error", onError);
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);

      if (console.error === filteredConsoleError) {
        console.error = originalConsoleError;
      }
    };
  }, []);

  useEffect(() => {
    messagesRef.current = messages;

    if (messages.length > 0) {
      setLastMessage(messages[messages.length - 1].content);
    }
  }, [messages]);

  useEffect(() => {
    const handleGenerateFeedback = async (messages: SavedMessage[]) => {
      console.log("handleGenerateFeedback");

      if (!interviewId || !userId) {
        console.log("Missing interview or user id");
        setFeedbackStatus("error");
        return;
      }

      setFeedbackStatus("generating");

      try {
        const { success, feedbackId: id } = await createFeedback({
          interviewId,
          userId,
          transcript: messages,
          feedbackId,
        });

        if (success && id) {
          router.push(`/interview/${interviewId}/feedback`);
        } else {
          console.log("Error saving feedback");
          setFeedbackStatus("error");
        }
      } catch (error) {
        console.log("Error generating feedback:", error);
        setFeedbackStatus("error");
      }
    };

    if (callStatus === CallStatus.FINISHED && !hasGeneratedFeedback.current) {
      hasGeneratedFeedback.current = true;

      if (type === "generate") {
        router.push("/");
      } else {
        const feedbackTimer = setTimeout(() => {
          handleGenerateFeedback(messagesRef.current);
        }, 1000);

        return () => clearTimeout(feedbackTimer);
      }
    }
  }, [callStatus, feedbackId, interviewId, router, type, userId]);

  const handleCall = async () => {
    hasGeneratedFeedback.current = false;
    setFeedbackStatus("idle");
    setMessages([]);
    setLastMessage("");
    setCallStatus(CallStatus.CONNECTING);

    if (type === "generate") {
      await vapi.start(process.env.NEXT_PUBLIC_VAPI_WORKFLOW_ID!, {
        variableValues: {
          username: userName,
          userid: userId,
        },
      });
    } else {
      let formattedQuestions = "";
      if (questions) {
        formattedQuestions = questions
          .map((question) => `- ${question}`)
          .join("\n");
      }

      await vapi.start(interviewer, {
        variableValues: {
          questions: formattedQuestions,
        },
      });
    }
  };

  const handleDisconnect = () => {
    setCallStatus(CallStatus.FINISHED);
    vapi.stop();
  };

  return (
    <>
      <div className="call-view">
        {/* AI Interviewer Card */}
        <div className="card-interviewer">
          <div className="avatar">
            <Image
              src="/ai-avatar.png"
              alt="profile-image"
              width={65}
              height={54}
              className="object-cover"
            />
            {isSpeaking && <span className="animate-speak" />}
          </div>
          <h3>AI Interviewer</h3>
        </div>

        {/* User Profile Card */}
        <div className="card-border">
          <div className="card-content">
            <Image
              src="/user-avatar.png"
              alt="profile-image"
              width={539}
              height={539}
              className="rounded-full object-cover size-[120px]"
            />
            <h3>{userName}</h3>
          </div>
        </div>
      </div>

      {messages.length > 0 && (
        <div className="transcript-border">
          <div className="transcript">
            <p
              key={lastMessage}
              className={cn(
                "transition-opacity duration-500 opacity-0",
                "animate-fadeIn opacity-100"
              )}
            >
              {lastMessage}
            </p>
          </div>
        </div>
      )}

      {feedbackStatus === "generating" && (
        <p className="text-center text-sm text-primary-200">
          Generating feedback...
        </p>
      )}

      {feedbackStatus === "error" && (
        <p className="text-center text-sm text-red-400">
          Feedback could not be generated. Check the server logs and try again.
        </p>
      )}

      <div className="w-full flex justify-center">
        {callStatus !== "ACTIVE" ? (
          <button className="relative btn-call" onClick={() => handleCall()}>
            <span
              className={cn(
                "absolute animate-ping rounded-full opacity-75",
                callStatus !== "CONNECTING" && "hidden"
              )}
            />

            <span className="relative">
              {callStatus === "INACTIVE" || callStatus === "FINISHED"
                ? "Call"
                : ". . ."}
            </span>
          </button>
        ) : (
          <button className="btn-disconnect" onClick={() => handleDisconnect()}>
            End
          </button>
        )}
      </div>
    </>
  );
};

export default Agent;
