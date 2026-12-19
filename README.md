# Saint Score

허밍·노래·악기 소리를 악보(MusicXML, PDF)와 MIDI로 바꿔 주는 웹앱입니다.
"어린이 악보 모드"를 켜면 멜로디만 남겨 다장조로 옮기고, 쉬운 리듬·쉬운 왼손·손가락 번호·색 계이름으로 적어 줍니다.

음원은 브라우저 안에서만 분석되며 서버로 보내지 않습니다.

- 사이트: https://hippojg-coder.github.io/saint-score/
- AI 채보: [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Apache-2.0, `vendor/BASIC-PITCH-LICENSE.txt`)
- 보컬 분리(가요 모드): [Demucs v4 / htdemucs](https://github.com/facebookresearch/demucs) ONNX 모델과 [demucs-web](https://github.com/timcsy/demucs-web) (MIT, `vendor/demucs/DEMUCS-WEB-LICENSE.txt`), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT, `vendor/ort/ORT-LICENSE.txt`). 브라우저 안(Web Worker)에서 돌아가며 음원은 밖으로 나가지 않음. 모델(약 180MB)은 Hugging Face(timcsy/demucs-web-onnx, 커밋 고정·SHA-256 확인)에서 받아 GitHub Pages 전송량을 아끼고, 처음 받은 뒤 브라우저 캐시에 보관. Hugging Face가 안 될 때만 예비 사본 `vendor/demucs/htdemucs.onnx.part1/2`(GitHub 파일 크기 제한 때문에 두 조각)를 씀.
- 가요 모드 왼손·템포: 분리된 드럼의 '쿵·짝' 반복으로 템포와 첫 박을 찾고, 베이스+기타 악기 소리의 음이름 세기(크로마)로 두 박마다 화음을 골라 왼손을 만듦 (초급·어린이: 마디마다 뿌리음, 중급 이상: 쿵짝). 조 추정에도 반주 화음을 함께 씀.

## 엔진 회귀시험

정답을 아는 합성음(8분·16분음표, 반음계, 비브라토, 쉼표, 피아노 반복음, 약한 첫 음, 음정 쏠림, 박자 지도)으로 채보 엔진을 채점합니다.

```
node tests/engine.test.mjs
```

GitHub에 올릴 때마다 자동으로 실행됩니다.

`tests/fixtures/canon-ai-notes.json`은 AI로 만든 피아노 곡(Baroque Canon Variations)을 Basic Pitch로 분석한 음 데이터로, 여러 성부 음악에서 어린이용 멜로디를 뽑는 시험에 씁니다. `simple-major-ai-notes.json`(Simple Major Melody)도 같은 용도입니다.

---
© 2026 김론론. All rights reserved. (Basic Pitch 관련 파일은 Apache-2.0, 글꼴 Pretendard·Noto Music은 SIL OFL 1.1)
