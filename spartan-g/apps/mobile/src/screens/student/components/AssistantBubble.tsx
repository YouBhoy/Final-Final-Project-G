import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Image,
  Text,
  TextInput,
  TouchableOpacity,
  Pressable,
  Modal,
  ScrollView,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  useWindowDimensions,
  Platform,
  Animated,
  AppState,
} from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lightColors, palette } from '@spartan-g/shared-ui';
import { useAuthStore, systemAssistantService, SYSTEM_ASSISTANT_GREETING, SYSTEM_ASSISTANT_SIGN_IN, SYSTEM_ASSISTANT_MAX_INPUT } from '@spartan-g/shared-services';
import { navigationRef } from '../../../navigation/navigationRef';
import { useSensitiveCapture } from '../../../security/ScreenCaptureBoundary';
import { ASSISTANT_CATEGORIES, type AssistantAction } from '@spartan-g/shared-services/src/services/system-assistant';
import { V1_FEATURES } from '../../../config/v1-features';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const BUBBLE_SIZE = 60;
const MARGIN = 20;
const INITIAL_LEFT = SCREEN_WIDTH - BUBBLE_SIZE - MARGIN;
const INITIAL_TOP = SCREEN_HEIGHT - BUBBLE_SIZE - MARGIN - 110;
const visibleAssistantCategories = ASSISTANT_CATEGORIES.filter(
  (category) => category.title !== 'Garden and Forest' || (V1_FEATURES.garden && V1_FEATURES.forest),
);

function isAssistantActionEnabled(action: AssistantAction) {
  if (action === 'garden') return V1_FEATURES.garden;
  if (action === 'forest') return V1_FEATURES.forest;
  return true;
}

interface ChatBubbleMsg {
  role: 'user' | 'assistant';
  text: string;
  actions?: readonly AssistantAction[];
}

export function AssistantBubble() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const chatWidth = Math.min(340, Math.max(0, width - 32));
  const session = useAuthStore((s) => s.session);
  const authStatus = useAuthStore((s) => s.status);
  const owner = authStatus === 'authenticated' && session?.role === 'student' ? session.uid : null;
  const [open, setOpen] = useState(false);
  const captureReady = useSensitiveCapture(open);
  const position = useRef(
    new Animated.ValueXY({ x: INITIAL_LEFT, y: INITIAL_TOP }),
  ).current;
  const [dragging, setDragging] = useState(false);
  const [messages, setMessages] = useState<ChatBubbleMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [chatOwner, setChatOwner] = useState(session);
  const [category, setCategory] = useState<number | null>(null);
  const [retry, setRetry] = useState<string | null>(null);

  const startPosRef = useRef({ x: 0, y: 0 });
  const startValueRef = useRef({ x: 0, y: 0 });
  const lastPosRef = useRef({ x: INITIAL_LEFT, y: INITIAL_TOP });
  const dragAccumRef = useRef(0);
  const scrollRef = useRef<ScrollView | null>(null);
  const inputFocusedRef = useRef(false);
  const mountedRef = useRef(true);
  const requestRef = useRef(0);
  const sendingRef = useRef(false);
  const visibleMessages = owner && chatOwner === session ? messages : [];

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; requestRef.current += 1; };
  }, []);

  useEffect(() => {
    // Session-memory only. Never display an outgoing student's history or a late reply to another user.
    requestRef.current += 1;
    sendingRef.current = false;
    setMessages([]);
    setInput('');
    setBanner(null);
    setLoading(false);
    setChatOwner(session);
    setCategory(null); setRetry(null); setOpen(false);
  }, [session, owner]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') return;
      requestRef.current += 1; sendingRef.current = false;
      setOpen(false); setLoading(false); Keyboard.dismiss();
    });
    return () => listener.remove();
  }, []);

  useFocusEffect(() => {
    try {
      const route = navigationRef.current?.getCurrentRoute() as
        | { name?: string }
        | undefined;
      const onWizard = route?.name === 'AssessmentWizard';
      setHidden(onWizard);
      if (onWizard) setOpen(false);
    } catch {
      setHidden(false);
    }
  });

  const clampPosition = (left: number, top: number) => {
    const maxLeft = Math.max(0, SCREEN_WIDTH - BUBBLE_SIZE);
    const maxTop = Math.max(0, SCREEN_HEIGHT - BUBBLE_SIZE - 110);
    return {
      left: Math.min(Math.max(0, left), maxLeft),
      top: Math.min(Math.max(0, top), maxTop),
    };
  };

  const onStartShouldSetResponder = useCallback(() => true, []);
  const onMoveShouldSetResponder = useCallback(() => true, []);

  const onResponderMove = useCallback(
    (event: GestureResponderEvent) => {
      if (!dragging) {
        setDragging(true);
        startPosRef.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
        };
        startValueRef.current = {
          x: lastPosRef.current.x,
          y: lastPosRef.current.y,
        };
      }
      if (event.nativeEvent) {
        const dx = event.nativeEvent.pageX - startPosRef.current.x;
        const dy = event.nativeEvent.pageY - startPosRef.current.y;
        dragAccumRef.current = Math.abs(dx) + Math.abs(dy);
        const clamped = clampPosition(
          startValueRef.current.x + dx,
          startValueRef.current.y + dy,
        );
        lastPosRef.current = { x: clamped.left, y: clamped.top };
        position.setValue({ x: clamped.left, y: clamped.top });
      }
    },
    [dragging, position],
  );

  const onResponderRelease = useCallback(() => {
    setDragging(false);
    if (dragAccumRef.current < 8) {
      setOpen(true);
    }
    dragAccumRef.current = 0;
  }, []);

  const scrollToEnd = useCallback(() => {
    scrollRef.current?.scrollToEnd?.({ animated: true });
  }, []);
  const closeChat = useCallback(() => {
    inputFocusedRef.current = false;
    Keyboard.dismiss();
    setOpen(false);
  }, []);
  const send = useCallback(async (question?: string) => {
    const currentAuth = useAuthStore.getState();
    if (!owner || currentAuth.status !== 'authenticated' || currentAuth.session !== session || currentAuth.session?.role !== 'student') {
      setBanner(SYSTEM_ASSISTANT_SIGN_IN);
      return;
    }
    const trimmed = (question ?? input).trim();
    if (!trimmed || sendingRef.current) return;
    sendingRef.current = true;
    const request = ++requestRef.current;
    const currentTurn = () => {
      const auth = useAuthStore.getState();
      return mountedRef.current && requestRef.current === request
        && auth.status === 'authenticated' && auth.session === session && auth.session?.role === 'student';
    };

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    setBanner(null);
    setRetry(null);

    try {
      const result = await systemAssistantService.reply(trimmed);
      if (currentTurn()) {
        setMessages((prev) => [...prev, { role: 'assistant', text: result.text, actions: result.actions }]);
        if (result.status === 'unavailable') { setRetry(trimmed); setBanner('Information unavailable. Retry only when you are ready.'); }
      }
    } catch {
      if (currentTurn()) { setRetry(trimmed); setBanner("I couldn't check that right now. Please try again."); }
    } finally {
      if (currentTurn()) { sendingRef.current = false; setLoading(false); }
    }
  }, [input, owner, session]);

  const follow = (action: AssistantAction) => {
    const auth = useAuthStore.getState();
    if (!isAssistantActionEnabled(action) || !owner || auth.session !== session || auth.status !== 'authenticated' || auth.session?.role !== 'student' || !navigationRef.isReady()) return;
    closeChat();
    if (action === 'forest') navigationRef.navigate('Student', { screen: 'Forest' });
    else {
      const tabs = { appointments: 'StudentAppointments', assessments: 'StudentAssignments', messages: 'StudentMessages', facilitators: 'StudentCourses', garden: 'StudentGarden', resources: 'StudentResources', profile: 'StudentProfile' } as const;
      if (!Object.prototype.hasOwnProperty.call(tabs, action)) return;
      navigationRef.navigate('Student', { screen: 'StudentTabs', params: { screen: tabs[action] } });
    }
  };

  useEffect(() => {
    if (messages.length > 0) scrollToEnd();
  }, [messages, scrollToEnd]);
  return (
    <>
      {!hidden && (
        <>
          <Animated.View
            style={[
              styles.bubble,
              {
                transform: position.getTranslateTransform(),
                opacity: dragging ? 0.85 : 1,
              },
            ]}
            onStartShouldSetResponder={onStartShouldSetResponder}
            onMoveShouldSetResponder={onMoveShouldSetResponder}
            onResponderMove={onResponderMove}
            onResponderRelease={onResponderRelease}
          >
            <TouchableOpacity
              activeOpacity={1}
              style={styles.bubbleInner}
              onPress={() => setOpen(true)}
            >
              <Image
                source={require('../../../../assets/floating-assistant-icon.png')}
                style={styles.bubbleIcon}
              />
            </TouchableOpacity>
          </Animated.View>
        </>
      )}

      {!hidden && (
        <Modal visible={open && captureReady} transparent animationType="fade" onRequestClose={closeChat}>
          <View style={styles.modalOverlay}>
            <Pressable testID="sparty-backdrop" style={StyleSheet.absoluteFillObject}
              accessibilityRole="button" accessibilityLabel="Close Sparty" onPress={closeChat} />
            <KeyboardAvoidingView style={styles.modalContent} pointerEvents="box-none"
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View style={[styles.chatViewport, {
                paddingTop: Math.max(16, insets.top), paddingBottom: Math.max(16, insets.bottom),
              }]} pointerEvents="box-none">
            <View testID="sparty-chat-card" style={[styles.chatCard, { width: chatWidth, height: Math.min(620, Math.max(180, height - insets.top - insets.bottom - 32)) }]}>
              <View style={styles.chatHeader}>
                <Image
                  source={require('../../../../assets/floating-assistant-icon.png')}
                  style={styles.chatAvatar}
                />
                <View style={{ flex: 1 }}><Text style={styles.chatTitle}>Sparty</Text><Text style={styles.availability}>{owner ? 'System help available · AI off' : 'Sign in required · AI off'}</Text></View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close Sparty" style={styles.closeTarget} onPress={closeChat}><Feather name="x" color="#FFFFFF" size={22} /></Pressable>
              </View>

              <View style={styles.chatAvoidArea}>
              <ScrollView
                style={styles.chatBody}
                ref={(r) => {
                  scrollRef.current = r;
                }}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                onLayout={() => { if (inputFocusedRef.current) scrollToEnd(); }}
                onContentSizeChange={() => { if (inputFocusedRef.current) scrollToEnd(); }}
              >
                {visibleMessages.length === 0 && (
                  <Text style={styles.chatEmpty}>
                    {owner ? SYSTEM_ASSISTANT_GREETING : SYSTEM_ASSISTANT_SIGN_IN}
                  </Text>
                )}
                {visibleMessages.map((m, i) => (
                  <View
                    key={i}
                    style={m.role === 'user' ? styles.userBubble : styles.assistantRow}
                  >
                    {m.role === 'assistant' && (
                      <Image
                        source={require('../../../../assets/floating-assistant-icon.png')}
                        style={styles.msgAvatar}
                      />
                    )}
                    <View style={m.role === 'user' ? undefined : styles.assistantBubble}>
                      <Text style={m.role === 'user' ? styles.userText : styles.assistantText}>
                        {m.text}
                      </Text>
                      {m.actions?.filter(isAssistantActionEnabled).map(action => <Pressable key={action} accessibilityRole="button" style={styles.question} onPress={() => follow(action)}><Text style={styles.questionText}>Open {action === 'forest' ? 'My Forest / History' : action} →</Text></Pressable>)}
                    </View>
                  </View>
                ))}
                {chatOwner === session && loading && (
                  <View style={styles.assistantRow}>
                    <Image
                      source={require('../../../../assets/floating-assistant-icon.png')}
                      style={styles.msgAvatar}
                    />
                    <View style={styles.assistantBubble}>
                      <ActivityIndicator color={palette.spartanRed} />
                    </View>
                  </View>
                )}
                {!!owner && <View style={styles.suggestions}>
                  <Text style={styles.suggestionTitle}>{category === null ? 'What would you like help with?' : visibleAssistantCategories[category].title}</Text>
                  {category !== null && <Pressable accessibilityRole="button" style={styles.question} onPress={() => setCategory(null)}><Text style={styles.questionText}>‹ All topics</Text></Pressable>}
                  {category === null ? visibleAssistantCategories.map((c, index) => <Pressable key={c.title} accessibilityRole="button" style={styles.question} onPress={() => setCategory(index)}><Text style={styles.questionText}>{c.title} ›</Text></Pressable>) : visibleAssistantCategories[category].questions.map(question => <Pressable key={question} accessibilityRole="button" accessibilityState={{ disabled: loading }} disabled={loading} style={styles.question} onPress={() => void send(question)}><Text style={styles.questionText}>{question}</Text></Pressable>)}
                </View>}
              </ScrollView>

              {chatOwner === session && banner && (
                <View style={styles.chatBanner}>
                  <Text style={styles.chatBannerText}>{banner}</Text>
                  {!!retry && <Pressable accessibilityRole="button" style={styles.question} disabled={loading} onPress={() => void send(retry)}><Text style={styles.questionText}>Retry question</Text></Pressable>}
                </View>
              )}

              <View style={styles.chatInputRow}>
                <TextInput
                  // Deterministic system help only; no Gemini request or personal chat write.
                  editable
                  style={styles.chatInput}
                  value={chatOwner === session ? input : ''}
                  onChangeText={setInput}
                  onFocus={() => { inputFocusedRef.current = true; scrollToEnd(); }}
                  onBlur={() => { inputFocusedRef.current = false; }}
                  placeholder="Ask about Spartan-G…"
                  placeholderTextColor={lightColors.textMuted}
                  multiline
                  maxLength={SYSTEM_ASSISTANT_MAX_INPUT}
                  accessibilityLabel="Message Sparty"
                />
                <TouchableOpacity style={styles.sendButton} onPress={() => void send()} activeOpacity={0.7}
                  accessibilityRole="button" accessibilityLabel="Send message to Sparty"
                  disabled={!owner || loading || !input.trim()} accessibilityState={{ disabled: !owner || loading || !input.trim() }}>
                  <Feather name="send" size={20} color={palette.white} />
                </TouchableOpacity>
              </View>

              <Text style={styles.chatCounter}>System help · Generative AI is off</Text>
              </View>
            </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 60,
    height: 60,
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  bubbleInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  modalContent: {
    flex: 1,
  },
  chatViewport: {
    flex: 1,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  chatCard: {
    flexShrink: 1,
    maxHeight: '100%',
    minHeight: 0,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
    overflow: 'hidden',
  },
  chatAvoidArea: {
    flex: 1,
    minHeight: 0,
  },
  chatHeader: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#991B1B',
  },
  chatAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    marginRight: 8,
  },
  chatTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  chatClose: { fontSize: 18, color: '#FFFFFF', paddingHorizontal: 4 },
  chatBody: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#FFFAF5',
    paddingHorizontal: 8,
  },
  chatEmpty: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 20,
    marginHorizontal: 12,
    marginVertical: 8,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 6,
    maxWidth: '80%',
  },
  userText: { color: '#FFFFFF', fontSize: 13 },
  assistantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  msgAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    marginRight: 8,
  },
  assistantBubble: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    maxWidth: '80%',
  },
  assistantText: { color: '#0F172A', fontSize: 13 },
  chatBanner: {
    flexShrink: 0,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 4,
  },
  chatBannerText: { color: '#D97706', fontSize: 12 },
  chatInputRow: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chatInput: {
    flex: 1,
    maxHeight: 80,
    minHeight: 40,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#0F172A',
    textAlignVertical: 'top',
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  chatCounter: {
    flexShrink: 0,
    alignSelf: 'center',
    fontSize: 11,
    color: '#94A3B8',
    paddingVertical: 4,
  },
  availability: { color: '#FFE4E6', fontSize: 11, marginTop: 2 },
  closeTarget: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  suggestions: { margin: 8, gap: 6, paddingBottom: 12 },
  suggestionTitle: { color: '#5C2430', fontWeight: '600', fontSize: 14, marginBottom: 3 },
  question: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FDECEF', justifyContent: 'center', marginTop: 4 },
  questionText: { color: '#981C34', fontSize: 13, lineHeight: 19 },
});
