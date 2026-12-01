import { getStateFromPath as parseStateFromPath, type LinkingOptions, type NavigatorScreenParams } from '@react-navigation/native';
import type {
  MobileAuthStackParamList,
  StudentMobileStackParamList,
  StudentMobileTabParamList,
  FacilitatorMobileStackParamList,
  FacilitatorMobileTabParamList,
} from '@spartan-g/shared-types';
import { useAuthStore } from '@spartan-g/shared-services';
import { V1_FEATURES } from '../config/v1-features';

// Linking's nested-screen inference requires React Navigation's state shape.
// Adapt the library-independent shared types without changing routes or URLs.
type LinkingRootParamList = {
  Auth: NavigatorScreenParams<MobileAuthStackParamList>;
  Student: NavigatorScreenParams<
    Omit<StudentMobileStackParamList, 'StudentTabs'> & {
      StudentTabs: NavigatorScreenParams<StudentMobileTabParamList>;
    }
  >;
  Facilitator: NavigatorScreenParams<
    Omit<FacilitatorMobileStackParamList, 'FacilitatorTabs'> & {
      FacilitatorTabs: NavigatorScreenParams<FacilitatorMobileTabParamList>;
    }
  >;
};

export const mobileLinking: LinkingOptions<LinkingRootParamList> = {
  prefixes: ['spartan-g://'],
  config: {
    screens: {
      Auth: {
        screens: {
          Login: 'login',
          Register: 'register',
          WebOnlyRedirect: 'web-only',
        },
      },
      Student: {
        screens: {
          StudentTabs: {
            screens: {
              StudentHome: 'student',
              StudentCourses: 'student/courses',
              StudentAssignments: 'student/assignments',
              StudentMessages: 'student/messages',
              StudentProfile: 'student/profile',
            },
          },
          CourseDetail: 'student/course/:courseId',
          AssignmentDetail: 'student/assignment/:assignmentId',
          ConversationDetail: 'student/conversation/:conversationId',
          ...(V1_FEATURES.forest ? { Forest: 'student/forest' } : {}),
        },
      },
      Facilitator: {
        screens: {
          FacilitatorTabs: {
            screens: {
              FacilitatorDashboard: 'facilitator',
              Appointments: 'facilitator/appointments',
              Messaging: 'facilitator/messages',
              WorkHoursSchedule: 'facilitator/work-hours',
              FacilitatorProfile: 'facilitator/profile',
            },
          },
          AppointmentDetail: 'facilitator/appointment/:appointmentId',
          ConversationDetail: 'facilitator/conversation/:conversationId',
          ManageCourse: 'facilitator/course/:courseId',
          GradeSubmission: 'facilitator/submission/:submissionId',
        },
      },
    },
  },
  getStateFromPath(path, options) {
    const normalizedPath = path.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (!V1_FEATURES.forest && (normalizedPath === 'forest' || normalizedPath === 'student/forest')) {
      const { status, session } = useAuthStore.getState();
      const homePath = status === 'authenticated' && session
        ? session.role === 'facilitator' ? 'facilitator' : 'student'
        : 'login';
      return parseStateFromPath(homePath, options);
    }
    return parseStateFromPath(path, options);
  },
};
