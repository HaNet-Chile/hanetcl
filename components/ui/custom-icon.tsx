import { AppColors } from '@/constants/design-tokens';
import * as React from "react"
import Svg, { Path, Circle, Rect, Line } from "react-native-svg"
import type { SvgProps } from "react-native-svg"

type IconProps = SvgProps & {
  name: 
    | 'home'
    | 'user'
    | 'star' // Iconoir Star
    | 'graduationcap' // Iconoir Graduation Cap
    | 'feed' // Solar Feed Linear
    | 'calendar' // Solar Calendar Linear
    | 'notes' // Solar Notes Linear
    | 'wallet' // Solar Wallet Outline
    | 'notification' // Mynaui Notification
    | 'warning' // Mingcute Warning
    | 'chevron-left'
    | 'chevron-right'
    | 'search'
    | 'check-circle'
    | 'book'
    | 'clock'
    | 'map-pin'
    | 'tag'
    | 'file-text'
    | 'link'
    | 'image'
    | 'camera'
    | 'plus'
    | 'close'
    | 'more'
    | 'share'
    | 'smile-plus'
    | 'pin'
    | 'view-day'
    | 'view-week'
    | 'view-year'
    | 'bell-notification' // Iconoir Bell Notification (HanetPrompt)
    | 'download-window' // Iconoir Download Data Window (HanetPrompt)
    | 'layers' // Iconoir Apple Shortcuts (HanetPrompt)
    | 'lock' // Figma (Wallet alert "PIN bloqueado")
    | 'server' // Figma (Wallet alert "No pudimos procesar tu solicitud")
    | 'arrow-left' // Figma (the alert's back button)
    | 'id-clipboard'; // A clipboard with a person (HanetPrompt: verify the institution's data)
  size?: number;
  color?: string;
}

export function CustomIcon({ name, size = 24, color = AppColors.textPrimary, ...props }: IconProps) {
  switch (name) {
    case 'bell-notification':
      return (
        <Svg width={size} height={size} viewBox="0 0 29 29" fill="none" {...props}>
          <Path d="M21.9114 13.2917C22.6146 19.787 25.375 21.75 25.375 21.75H3.625C3.625 21.75 7.25 19.1722 7.25 10.15C7.25 8.09899 8.01384 6.13199 9.37348 4.68171C10.7331 3.23143 12.5772 2.41667 14.5 2.41667C14.9076 2.41667 15.3117 2.45328 15.7083 2.5248" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M26.5833 6.04167C26.5833 8.0437 24.9604 9.66667 22.9583 9.66667C20.9563 9.66667 19.3333 8.0437 19.3333 6.04167C19.3333 4.03963 20.9563 2.41667 22.9583 2.41667C24.9604 2.41667 26.5833 4.03963 26.5833 6.04167Z" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M16.5904 25.375C16.378 25.7412 16.0731 26.0452 15.7062 26.2565C15.3393 26.4678 14.9234 26.5791 14.5 26.5791C14.0766 26.5791 13.6607 26.4678 13.2938 26.2565C12.927 26.0452 12.622 25.7412 12.4096 25.375" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'download-window':
      return (
        <Svg width={size} height={size} viewBox="0 0 29 29" fill="none" {...props}>
          <Path d="M16.9167 25.375H4.41667C3.3121 25.375 2.41667 24.4796 2.41667 23.375V5.625C2.41667 4.52043 3.3121 3.625 4.41666 3.625H24.5833C25.6879 3.625 26.5833 4.52043 26.5833 5.625V16.9167" stroke={color} strokeWidth={2} strokeLinecap="round" />
          <Path d="M2.41667 8.45833L26.5833 8.45833" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M6.04167 6.05375L6.05375 6.04032M9.66667 6.05375L9.67875 6.04032M13.2917 6.05375L13.3038 6.04032" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M23.5625 19.3333V26.5833M26.5833 23.5625L23.5625 26.5833L20.5417 23.5625" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'lock':
      return (
        <Svg width={size} height={size} viewBox="0 0 35 35" fill="none" {...props}>
          <Path d="M23.3333 17.5H25.65C25.9814 17.5 26.25 17.7686 26.25 18.1V28.5667C26.25 28.898 25.9814 29.1667 25.65 29.1667H9.35C9.01863 29.1667 8.75 28.898 8.75 28.5667V18.1C8.75 17.7686 9.01863 17.5 9.35 17.5H11.6667M23.3333 17.5V11.6667C23.3333 9.72222 22.1667 5.83333 17.5 5.83333C12.8333 5.83333 11.6667 9.72222 11.6667 11.6667V17.5M23.3333 17.5H11.6667" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'server':
      return (
        <Svg width={size} height={size} viewBox="-0.5 -0.5 28.5 28.668" fill="none" {...props}>
          <Path d="M1.25 21.1195C1.25 18.6212 1.25 17.3734 1.9825 16.5972C2.715 15.8209 3.8925 15.8209 6.25 15.8209H21.25C23.6075 15.8209 24.785 15.8209 25.5175 16.5972C26.25 17.3734 26.25 18.6212 26.25 21.1195C26.25 23.6177 26.25 24.8655 25.5175 25.6417C24.785 26.418 23.6075 26.418 21.25 26.418H6.25C3.8925 26.418 2.715 26.418 1.9825 25.6417C1.25 24.8655 1.25 23.6177 1.25 21.1195ZM1.25 6.54853C1.25 4.05028 1.25 2.80247 1.9825 2.02624C2.715 1.25001 3.8925 1.25001 6.25 1.25001H21.25C23.6075 1.25001 24.785 1.25001 25.5175 2.02624C26.25 2.80247 26.25 4.05028 26.25 6.54853C26.25 9.04678 26.25 10.2946 25.5175 11.0708C24.785 11.847 23.6075 11.847 21.25 11.847H6.25C3.8925 11.847 2.715 11.847 1.9825 11.0708C1.25 10.2946 1.25 9.04678 1.25 6.54853Z" stroke={color} strokeWidth={2.5} />
          <Path d="M12.5002 6.54688H21.2502M6.25024 6.54688H8.75024M12.5002 21.1178H21.2502M6.25024 21.1178H8.75024" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
        </Svg>
      );
    case 'arrow-left':
      return (
        <Svg width={size} height={size} viewBox="38 23 24 16" fill="none" {...props}>
          <Path d="M45.7803 26.4697C46.0732 26.7626 46.0732 27.2374 45.7803 27.5303L43.0607 30.25H57.75C58.1642 30.25 58.5 30.5858 58.5 31C58.5 31.4142 58.1642 31.75 57.75 31.75H43.0607L45.7803 34.4697C46.0732 34.7626 46.0732 35.2374 45.7803 35.5303C45.4874 35.8232 45.0126 35.8232 44.7197 35.5303L40.7197 31.5303C40.4268 31.2374 40.4268 30.7626 40.7197 30.4697L44.7197 26.4697C45.0126 26.1768 45.4874 26.1768 45.7803 26.4697Z" fill={color} />
        </Svg>
      );
    case 'id-clipboard':
      return (
        <Svg width={size} height={size} viewBox="0 0 29 29" fill="none" {...props}>
          <Path d="M10.5 4.83333H7.25C6.14543 4.83333 5.25 5.72876 5.25 6.83333V24.1667C5.25 25.2712 6.14543 26.1667 7.25 26.1667H21.75C22.8546 26.1667 23.75 25.2712 23.75 24.1667V6.83333C23.75 5.72876 22.8546 4.83333 21.75 4.83333H18.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
          <Path d="M10.5 3.41667C10.5 2.86438 10.9477 2.41667 11.5 2.41667H17.5C18.0523 2.41667 18.5 2.86438 18.5 3.41667V6.25C18.5 6.80228 18.0523 7.25 17.5 7.25H11.5C10.9477 7.25 10.5 6.80228 10.5 6.25V3.41667Z" stroke={color} strokeWidth={2} strokeLinejoin="round" />
          <Circle cx="14.5" cy="14" r="3" stroke={color} strokeWidth={2} />
          <Path d="M9.66667 21.75C10.4 19.6 12.25 18.5 14.5 18.5C16.75 18.5 18.6 19.6 19.3333 21.75" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    case 'layers':
      return (
        <Svg width={size} height={size} viewBox="0 0 28 28" fill="none" {...props}>
          <Path d="M16.1475 3.69992L24.1818 8.81268C25.4168 9.59859 25.4168 11.4014 24.1818 12.1873L16.1475 17.3001C14.8372 18.1339 13.1628 18.1339 11.8525 17.3001L3.81817 12.1873C2.58318 11.4014 2.58317 9.59859 3.81817 8.81268L11.8525 3.69992C13.1628 2.86612 14.8372 2.86612 16.1475 3.69992Z" stroke={color} strokeWidth={2} />
          <Path d="M21.3333 14L24.1818 15.8127C25.4168 16.5986 25.4168 18.4014 24.1818 19.1873L16.1475 24.3001C14.8372 25.1339 13.1628 25.1339 11.8525 24.3001L3.81817 19.1873C2.58318 18.4014 2.58318 16.5986 3.81818 15.8127L6.66667 14" stroke={color} strokeWidth={2} />
        </Svg>
      );
    case 'clock':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth={1.5} />
          <Path d="M12 6v6l4 2" stroke={color} strokeWidth={1.5} />
        </Svg>
      );
    case 'map-pin':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" stroke={color} strokeWidth={1.5} />
          <Circle cx="12" cy="10" r="3" stroke={color} strokeWidth={1.5} />
        </Svg>
      );
    case 'tag':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" stroke={color} strokeWidth={1.5} />
          <Line x1="7" y1="7" x2="7.01" y2="7" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
        </Svg>
      );
    case 'file-text':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke={color} strokeWidth={1.5} />
          <Path d="M14 2v6h6" stroke={color} strokeWidth={1.5} />
          <Line x1="16" y1="13" x2="8" y2="13" stroke={color} strokeWidth={1.5} />
          <Line x1="16" y1="17" x2="8" y2="17" stroke={color} strokeWidth={1.5} />
          <Line x1="10" y1="9" x2="8" y2="9" stroke={color} strokeWidth={1.5} />
        </Svg>
      );
    case 'link':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M10 14a4.5 4.5 0 0 0 6.36 0l3.18-3.18a4.5 4.5 0 0 0-6.36-6.36l-1.06 1.06" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          <Path d="M14 10a4.5 4.5 0 0 0-6.36 0l-3.18 3.18a4.5 4.5 0 0 0 6.36 6.36l1.06-1.06" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      );
    case 'image':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="3" y="3" width="18" height="18" rx="3" stroke={color} strokeWidth={1.5} />
          <Circle cx="8.5" cy="8.5" r="1.5" stroke={color} strokeWidth={1.5} />
          <Path d="M21 15l-5-5L5 21" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'camera':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.6l1.4-2h7l1.4 2h1.6A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
          <Circle cx="12" cy="13" r="3.5" stroke={color} strokeWidth={1.5} />
        </Svg>
      );
    case 'home':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M2 8L11.7317 3.13416C11.9006 3.04971 12.0994 3.0497 12.2683 3.13416L22 8" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M20 11V19C20 20.1046 19.1046 21 18 21H6C4.89543 21 4 20.1046 4 19V11" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'user':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M5 20V19C5 15.134 8.13401 12 12 12C15.866 12 19 15.134 19 19V20" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M12 12C14.2091 12 16 10.2091 16 8C16 5.79086 14.2091 4 12 4C9.79086 4 8 5.79086 8 8C8 10.2091 9.79086 12 12 12Z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'star':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'graduationcap':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 4L2 9l10 5 10-5-10-5z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M5 10.5v5.044a2 2 0 001.325 1.884l5 1.786a2 2 0 001.35 0l5-1.786A2 2 0 0019 15.544V10.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M22 9v7" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'feed':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="4" y="4" width="16" height="16" rx="4" stroke={color} strokeWidth={1.5} />
          <Path d="M8 10h8M8 14h5" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'calendar':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="4" y="5" width="16" height="16" rx="4" stroke={color} strokeWidth={1.5} />
          <Path d="M16 3v4M8 3v4M4 11h16M8 15h.01M12 15h.01M16 15h.01" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'notes':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M15 4H7a4 4 0 00-4 4v8a4 4 0 004 4h10a4 4 0 004-4V10.4a2 2 0 00-.586-1.414l-4-4A2 2 0 0015 4z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M15 4v4a2 2 0 002 2h4M9 12h6M9 16h4" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'wallet':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="3" y="6" width="18" height="13" rx="4" stroke={color} strokeWidth={1.5} />
          <Path d="M16 12.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" stroke={color} strokeWidth={1.5} />
          <Path d="M21 11V9a4 4 0 00-4-4H7M3 12h5" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'notification':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 4a5 5 0 00-5 5v3c0 1.1-.9 2-2 2h14c-1.1 0-2-.9-2-2V9a5 5 0 00-5-5zM10 17a2 2 0 004 0" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'warning':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M11 10.024A.975.975 0 1113 10v2.951a.975.975 0 11-2-.024V10zM12 17.5a1 1 0 100-2 1 1 0 000 2z" fill={color} />
          <Path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zM3.5 12a8.5 8.5 0 1117 0 8.5 8.5 0 01-17 0z" fill={color} />
        </Svg>
      );
    case 'chevron-left':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M15 18l-6-6 6-6" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'chevron-right':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M9 18l6-6-6-6" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'search':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Circle cx="11" cy="11" r="6.5" stroke={color} strokeWidth={1.5} />
          <Path d="m16 16 4.5 4.5" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      );
    case 'check-circle':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" stroke={color} strokeWidth={1.5} />
          <Path d="M8 11.857l2.5 2.5L15.857 9" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'book':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'plus':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      );
    case 'close':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      );
    case 'more':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Circle cx="5" cy="12" r="1.8" fill={color} />
          <Circle cx="12" cy="12" r="1.8" fill={color} />
          <Circle cx="19" cy="12" r="1.8" fill={color} />
        </Svg>
      );
    case 'share':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'smile-plus':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Circle cx="11" cy="13" r="8" stroke={color} strokeWidth={1.7} />
          <Path d="M8 15c.8 1 1.8 1.5 3 1.5s2.2-.5 3-1.5M8.5 11h.01M13.5 11h.01M19 2v5M16.5 4.5h5" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'pin':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'view-day':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="4" y="4" width="16" height="16" rx="4" stroke={color} strokeWidth={1.5} />
          <Path d="M4 9h16M8.5 13h7M8.5 16.5h4" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      );
    case 'view-week':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="4" y="4" width="16" height="16" rx="4" stroke={color} strokeWidth={1.5} />
          <Path d="M4 9h16M9.33 9v11M14.67 9v11" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      );
    case 'view-year':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...props}>
          <Rect x="4" y="4" width="7" height="7" rx="2" stroke={color} strokeWidth={1.5} />
          <Rect x="13" y="4" width="7" height="7" rx="2" stroke={color} strokeWidth={1.5} />
          <Rect x="4" y="13" width="7" height="7" rx="2" stroke={color} strokeWidth={1.5} />
          <Rect x="13" y="13" width="7" height="7" rx="2" stroke={color} strokeWidth={1.5} />
        </Svg>
      );
    default:
      return null;
  }
}
