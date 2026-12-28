---
title: "서버에서 폰까지, FCM 푸시가 가는 길"
description: "iOS는 APNs를 한 번 거치고 Android는 바로 간다. 만료된 토큰을 처리하는 방법"
date: "2026-09-05"
tags: ["외부연동", "BullMQ"]
qa_done: true
rewritten: true
project: "jarvis"
phase: "alert"
---

## 앱이 꺼져 있어도 알림이 오려면

서버가 앱과 계속 연결을 유지하면 배터리를 많이 쓰고, iOS에서는 애초에 막혀있다

그래서 백그라운드 푸시는 각 OS가 제공하는 공식 채널을 거쳐야 한다

Android는 FCM, iOS는 APNs

FCM(Firebase Cloud Messaging)은 이 둘에 같은 방법으로 보낼 수 있게 해주는 Google 서비스다

Android는 FCM이 바로 보내고, iOS는 FCM이 APNs에 넘겨서 보낸다

자주 나오는 말은 이 정도

- APNs: Apple의 푸시 알림 서비스
- Device Token: 어느 기기로 보낼지 알려 주는 값. 앱을 다시 깔면 바뀐다
- firebase-admin: 서버에서 쓰는 Firebase SDK
- Silent Push: 화면에 안 뜨는 푸시. 앱이 뒤에서 데이터를 받아 올 때 쓴다

## 서버에서 폰까지

앱이 실행되면 Device Token을 발급받아 서버에 등록한다 (`POST /devices`)

서버는 토큰과 함께 iOS인지 Android인지도 저장해 둔다

보낼 시간이 되면 서버가 FCM에 `send(token, platform, payload)`를 호출한다

여기서 갈라진다

iOS 토큰이면 FCM이 APNs로 넘겨서 기기에 전달되고, Android/Web 토큰이면 FCM이 바로 기기로 보낸다

토큰이 만료됐으면 FCM이 `messaging/registration-token-not-registered` 에러를 돌려주고, 서버는 이걸 받아서 해당 기기를 비활성화한다

## JARVIS 코드로 보기

### 보내는 쪽은 `send()`만 부른다

```typescript
@Injectable()
export class FirebaseService {
  constructor(
    @Inject(FIREBASE_APP_TOKEN) private readonly firebaseApp: App,
    private readonly deviceRepository: DeviceRepository,
  ) {}

  async send(token: string, platform: Platform, payload: FcmPayload): Promise<void> {
    const message = this.buildMessage(token, platform, payload);

    try {
      await getMessaging(this.firebaseApp).send(message);
    } catch (err: unknown) {
      if (this.isExpiredTokenError(err)) {
        // 만료된 토큰 → 기기 비활성화 (재발송 불필요)
        await this.deviceRepository.deactivateByToken(token);
        return;  // throw하지 않음 — 다른 기기에 계속 발송
      }
      throw err;  // 네트워크 에러 등은 부른 쪽에서 처리
    }
  }
}
```

코드에서 볼 건 두 가지다

토큰이 만료됐다는 에러만 걸러서 기기를 끄고 넘어간다. 나머지 에러는 그대로 던져서 부른 쪽이 정하게 한다

한 기기 토큰이 죽었다고 다른 기기 발송까지 막을 이유는 없다

### iOS와 Android는 보내는 모양이 다르다

```typescript
private buildMessage(token: string, platform: Platform, payload: FcmPayload): Message {
  if (platform === Platform.IOS) {
    // iOS — APNs 네이티브 포맷
    return {
      token,
      apns: {
        payload: {
          aps: {
            // silent push에는 alert와 sound를 넣지 않아야 화면에 안 뜬다
            alert: payload.silent
              ? undefined
              : { title: payload.title, body: payload.body },
            sound: payload.silent ? undefined : 'default',
            contentAvailable: payload.silent ? true : undefined,  // silent push
          },
        },
      },
    };
  }

  if (platform === Platform.WEB) {
    // notification까지 넣으면 브라우저에 알림이 두 번 뜬다
    return { token, data: { title: payload.title, body: payload.body } };
  }

  // Android
  return {
    token,
    notification: {
      title: payload.title,
      body: payload.body,
    },
    data: {
      title: payload.title,   // 앱에서 커스텀 처리용 data payload 추가
      body: payload.body,
    },
  };
}
```

다른 곳은 세 군데다. 이 코드는 iOS에서만 Silent를 따로 처리한다. Android는 아직 일반 알림으로 나간다

JARVIS에 있는 코드는 Silent여도 `alert`를 같이 보낸다. 그러면 화면에 뜰 수 있어서 위 코드에서는 뺐다

| | iOS | Android |
|--|-----|---------|
| 구조 | `apns.payload.aps` | `notification` + `data` |
| Silent | `aps.contentAvailable: true` | FCM data-only message |
| 소리 | `aps.sound: 'default'` | FCM 자동 처리 |

제목과 본문만 보낸다면 공통 `notification` 하나로도 iOS와 Android에 다 뜬다

소리나 Silent처럼 플랫폼마다 다른 설정이 필요할 때 이렇게 나눈다

### 토큰 만료 감지하기

```typescript
private isExpiredTokenError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    err.code === 'messaging/registration-token-not-registered'
  );
}
```

에러 코드는 `err.code`로 읽는다. JARVIS 코드는 아직 안쪽에 있는 `errorInfo.code`를 읽는다. 지금 쓰는 v14에서는 동작하지 않아서 이렇게 고쳐야 한다

```typescript
// ❌ SDK 내부 필드라 v14에서는 undefined
err.errorInfo?.code === 'messaging/registration-token-not-registered'

// ✅ v9, v12, v14에서 모두 읽힌다
err.code === 'messaging/registration-token-not-registered'
```

만료된 토큰이면 `deactivateByToken()`으로 DB에서 비활성화하고 return

여기서 예외를 던지면 다시 보내 봐야 똑같이 실패한다

### 여러 기기에 동시 발송하기

```typescript
// alert-poll.processor.ts
await Promise.all(
  devices.map((device) =>
    this.firebaseService.send(device.token, device.platform, {
      title: alert.title,
      body: alert.body,
    }),
  ),
);
```

`Promise.all`로 모든 기기에 한꺼번에 보낸다. 토큰이 만료된 기기는 `send()` 안에서 처리하고 넘어가서 다른 기기에 영향이 없다

보낼 내용은 이게 전부다

```typescript
export interface FcmPayload {
  title: string;
  body: string;
  silent?: boolean;  // true면 화면에 안 뜨고 백그라운드 실행만
}
```

## 막히기 쉬운 것

`errorInfo.code`를 읽던 코드는 SDK v14에서 조용히 멈춘다

`errorInfo`가 없어져서 만료된 토큰을 알아보지 못하고, 에러도 따로 나지 않는다. 공개된 필드인 `err.code`를 써야 한다

iOS 알림이 안 온다면 코드보다 먼저 Firebase 콘솔의 APNs 인증 키(.p8) 등록부터 확인하는 게 낫다

`Promise.all`은 기기 하나에서 예외가 나면 바로 실패로 끝난다. 이미 시작한 나머지 발송은 멈추지 않는다

JARVIS는 하나라도 실패하면 알림 전체를 실패로 적는다. 나머지 기기에는 알림이 갔는데도 그렇다. `allSettled`로 기기마다 결과를 따로 보는 게 맞다

기기를 언제 등록하는지도 봐야 한다

앱 최초 실행 시 토큰을 발급받아 서버에 등록하는데, 이 등록이 끝나기 전에 알림을 보내려 하면 기기 목록이 비어있어서 아무 데도 안 간다
