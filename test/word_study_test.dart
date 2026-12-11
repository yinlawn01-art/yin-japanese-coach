import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:yin_japanese_coach/app_look.dart';
import 'package:yin_japanese_coach/favorite_flashcard_page.dart';
import 'package:yin_japanese_coach/learning_page.dart';
import 'package:yin_japanese_coach/main.dart';
import 'package:yin_japanese_coach/vocabulary_data.dart';
import 'package:yin_japanese_coach/word_study.dart';

Vocabulary sample(int index) {
  return Vocabulary(
    kanji: '語$index',
    hiragana: 'ご$index',
    romaji: 'go$index',
    meaning: '意思$index',
    wordType: '🔵 名詞',
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    wordStudy.reset();
    zhJaStudy.reset();
    words
      ..clear()
      ..addAll(List.generate(12, sample));
  });

  tearDown(() {
    wordStudy.reset();
    zhJaStudy.reset();
    words.clear();
  });

  test('加10 個單字 appends the next flashcard numbers', () {
    expect(wordStudy.addBatch(words.length), 10);
    expect(wordStudy.indexes, List.generate(10, (index) => index));
    expect(wordStudy.nextIndex, 10);

    expect(wordStudy.addBatch(words.length), 2);
    expect(wordStudy.indexes, List.generate(12, (index) => index));
    expect(wordStudy.nextIndex, 10);
  });

  test('a second pass skips words already in 單字學習', () {
    wordStudy.indexes = [0, 1, 2];
    wordStudy.nextIndex = 0;

    expect(wordStudy.addBatch(5, count: 10), 2);
    expect(wordStudy.indexes, [0, 1, 2, 3, 4]);
    expect(wordStudy.nextIndex, 0);
  });

  test('O removes a word and the session can be restored', () {
    wordStudy.addBatch(words.length);
    wordStudy.beginSession();
    expect(wordStudy.removeAt(0), isFalse);
    expect(wordStudy.indexes.first, 1);
    expect(wordStudy.indexes, hasLength(9));

    wordStudy.restoreSession();
    expect(wordStudy.indexes, List.generate(10, (index) => index));
    expect(wordStudy.nextIndex, 10);
  });

  test('repeating plus ten keeps the snapshot and continues in order', () {
    wordStudy.indexes = [3];
    wordStudy.nextIndex = 4;
    wordStudy.beginSession();
    expect(wordStudy.removeAt(0), isTrue);

    wordStudy.restoreSession();
    wordStudy.addBatch(words.length);
    expect(wordStudy.indexes, [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1]);
    expect(wordStudy.nextIndex, 2);
  });

  test('ten new words continue from the cursor without restoring', () {
    wordStudy.indexes = [3];
    wordStudy.nextIndex = 4;
    wordStudy.beginSession();
    wordStudy.removeAt(0);

    wordStudy.addBatch(words.length);
    expect(wordStudy.indexes, [4, 5, 6, 7, 8, 9, 10, 11, 0, 1]);
    expect(wordStudy.sessionSnapshot, [3]);
  });

  test('重新整理 sends the next words back to flashcard 1', () async {
    wordStudy.addBatch(words.length);
    wordStudy.beginSession();
    expect(wordStudy.nextIndex, 10);
    expect(wordStudy.indexes, hasLength(10));

    wordStudy.restartFromBeginning();
    expect(wordStudy.indexes, isEmpty);
    expect(wordStudy.nextIndex, 0);
    expect(wordStudy.sessionSnapshot, List.generate(10, (index) => index));

    await wordStudy.save();
    wordStudy.reset();
    await wordStudy.load();
    expect(wordStudy.indexes, isEmpty);
    expect(wordStudy.nextIndex, 0);
    expect(wordStudy.sessionSnapshot, List.generate(10, (index) => index));

    expect(wordStudy.addBatch(words.length), 10);
    expect(wordStudy.indexes, List.generate(10, (index) => index));
    expect(wordStudy.nextIndex, 10);
  });

  test('the queue is saved', () async {
    wordStudy.addBatch(words.length);
    wordStudy.beginSession();
    await wordStudy.save();

    wordStudy.reset();
    await wordStudy.load();
    expect(wordStudy.indexes, List.generate(10, (index) => index));
    expect(wordStudy.nextIndex, 10);
    expect(wordStudy.sessionSnapshot, List.generate(10, (index) => index));
  });

  testWidgets('學習 offers a larger square 單字學習 button', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();

    final addSize = tester.getSize(
      find.widgetWithText(ElevatedButton, '加10 個單字(1)'),
    );
    final studySize = tester.getSize(
      find.widgetWithText(ElevatedButton, '日→中單字(0)'),
    );
    expect(addSize, const Size(288, 36));
    expect(studySize, studyQueueButtonSize);
    expect(tester.widget<Text>(find.text('加10 個單字(1)')).style?.fontSize, 16.5);
    expect(tester.widget<Text>(find.text('日→中單字(0)')).style?.fontSize, 52);
    expect(
      tester
          .widget<ElevatedButton>(
            find.widgetWithText(ElevatedButton, '日→中單字(0)'),
          )
          .onPressed,
      isNull,
    );

    await tester.tap(find.text('加10 個單字(1)'));
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(10)'), findsOneWidget);

    await tester.tap(find.text('日→中單字(10)'));
    await tester.pumpAndSettle();
    expect(find.text('(1 of 10)'), findsOneWidget);
    expect(find.text('語0'), findsWidgets);
    expect(find.text('go0'), findsNothing);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('意思0'), findsNothing);
    expect(find.byIcon(Icons.star_border), findsOneWidget);
    expect(find.byIcon(Icons.star), findsNothing);

    final answerSize = tester.getSize(
      find.widgetWithText(ElevatedButton, '答案'),
    );
    expect(answerSize, const Size(336, 64));

    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    expect(find.text('意思0'), findsOneWidget);
    expect(find.text('ご0'), findsOneWidget);
    expect(find.text('go0'), findsOneWidget);
    expect(tester.widget<Text>(find.text('go0')).style?.fontSize, 48);
    expect(tester.widget<Text>(find.text('go0')).style?.color, Colors.red);
    expect(find.text('詞性：🔵 名詞'), findsOneWidget);
    expect(find.text('例句'), findsOneWidget);
    expect(find.byIcon(Icons.star_border), findsWidgets);
    expect(find.byIcon(Icons.star), findsNothing);

    final known = find.widgetWithText(ElevatedButton, 'O');
    final unknown = find.widgetWithText(ElevatedButton, 'X');
    final knownRect = tester.getRect(known);
    final unknownRect = tester.getRect(unknown);
    expect(knownRect.width, closeTo(knownRect.height, 0.1));
    expect(unknownRect.width, closeTo(unknownRect.height, 0.1));
    expect(knownRect.left, lessThan(unknownRect.left));
    expect(unknownRect.left - knownRect.right, closeTo(56, 1));
    expect(tester.widget<Text>(find.text('O')).style?.color, Colors.green);
    expect(tester.widget<Text>(find.text('X')).style?.color, Colors.red);

    await tester.tap(unknown);
    await tester.pumpAndSettle();
    expect(find.text('(2 of 10)'), findsOneWidget);
    expect(find.text('語1'), findsWidgets);
    expect(find.text('意思0'), findsNothing);
    expect(find.text('答案'), findsOneWidget);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(10)'), findsOneWidget);

    await tester.tap(find.text('日→中單字(10)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();
    expect(find.text('(1 of 9)'), findsOneWidget);
    expect(find.text('語1'), findsWidgets);
    expect(find.text('答案'), findsOneWidget);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(9)'), findsOneWidget);
  });

  testWidgets('重新整理 is at the top and the next batch starts at word 1', (
    tester,
  ) async {
    wordStudy.indexes = [3, 4, 5];
    wordStudy.nextIndex = 6;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();

    final reset = find.text('重新整理 (單字)');
    final add = find.text('加10 個單字(7)');
    expect(reset, findsOneWidget);
    expect(tester.getTopLeft(reset).dy, lessThan(tester.getTopLeft(add).dy));
    expect(
      tester.getSize(find.widgetWithText(ElevatedButton, '重新整理 (單字)')),
      studyResetButtonSize,
    );

    await tester.tap(reset);
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(0)'), findsOneWidget);
    expect(wordStudy.nextIndex, 0);
    expect(wordStudy.indexes, isEmpty);

    await tester.tap(find.text('加10 個單字(1)'));
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(10)'), findsOneWidget);
    expect(wordStudy.indexes.first, 0);

    await tester.tap(find.text('日→中單字(10)'));
    await tester.pumpAndSettle();
    expect(find.text('(1 of 10)'), findsOneWidget);
    expect(find.text('語0'), findsWidgets);
  });

  testWidgets('重新整理(中→日學習) is below 單字學習 and restarts that list', (
    tester,
  ) async {
    zhJaStudy.indexes = [2, 3];
    zhJaStudy.nextIndex = 4;
    await zhJaStudy.save();
    wordStudy.indexes = [0];
    wordStudy.nextIndex = 1;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();

    final study = find.widgetWithText(ElevatedButton, '日→中單字(1)');
    final reset = find.text('重新整理(中→日學習)');
    final studyRect = tester.getRect(study);
    final resetRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '重新整理(中→日學習)'),
    );
    final addRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '加10 個單字到中→日學習(5)'),
    );
    expect(resetRect.top, closeTo(600 * 0.60, 2));
    expect(resetRect.top, greaterThan(studyRect.bottom));
    expect(resetRect.top, lessThan(addRect.top));
    expect(resetRect.size, studyResetButtonSize);
    expect(
      tester.getSize(find.widgetWithText(ElevatedButton, '中→日單字(2)')).height,
      144,
    );

    await tester.tap(reset);
    await tester.pumpAndSettle();
    expect(find.text('中→日單字(0)'), findsOneWidget);
    expect(zhJaStudy.indexes, isEmpty);
    expect(zhJaStudy.nextIndex, 0);
    expect(wordStudy.indexes, [0]);
    expect(wordStudy.nextIndex, 1);
  });

  testWidgets('Chinese and Japanese use bundled fonts', (tester) async {
    await tester.pumpWidget(const MyApp());
    await tester.pump();

    final style = Theme.of(
      tester.element(find.byType(HomePage)),
    ).textTheme.bodyMedium;
    expect(style?.fontFamily, 'AppText');
    expect(style?.fontFamilyFallback, contains('AppJapanese'));
    expect(style?.fontFamilyFallback, contains('AppEmoji'));
  });

  testWidgets('homepage lists 學習 first and the title', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: HomePage()));
    await tester.pumpAndSettle();

    final title = find.byKey(const Key('home-title'));
    final learning = find.text('學習');
    final kana = find.text('五十音');
    expect(title, findsOneWidget);
    expect(
      (tester.widget<Image>(title).image as AssetImage).assetName,
      'assets/home_title.png',
    );
    expect(find.text('にちまんまん'), findsNothing);
    expect(tester.getSize(title).width, closeTo((800 - 40) * 1.2, 1));
    expect(tester.getTopLeft(title).dy, closeTo(600 * 0.10, 2));
    expect(learning, findsOneWidget);
    expect(
      tester.getTopLeft(learning).dy,
      lessThan(tester.getTopLeft(kana).dy),
    );

    final button = tester.widget<ElevatedButton>(
      find.widgetWithText(ElevatedButton, '學習'),
    );
    expect(
      tester.getSize(find.widgetWithText(ElevatedButton, '學習')).height,
      closeTo(56.7, 0.1),
    );
    expect(
      tester.getSize(find.widgetWithText(ElevatedButton, '學習')).width,
      closeTo((800 - 40) * 0.63, 1),
    );
    expect(
      button.style?.backgroundColor?.resolve(const <WidgetState>{}),
      const Color(0x99FFFFFF),
    );
    expect(tester.widget<Text>(find.text('學習')).style?.fontSize, 28.8);
    expect(
      tester.getTopLeft(find.widgetWithText(ElevatedButton, '學習')).dy -
          tester.getBottomLeft(find.textContaining('Words Loaded')).dy,
      closeTo(30, 2),
    );
  });

  testWidgets('homepage fits an iPhone screen', (tester) async {
    Future<void> expectFit(Size size) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
      tester.view.viewPadding = const FakeViewPadding(top: 47, bottom: 34);
      await tester.pumpWidget(const MaterialApp(home: HomePage()));
      await tester.pumpAndSettle();

      final title = tester.getRect(find.byKey(const Key('home-title')));
      expect(title.top, closeTo(size.height * 0.10, 4));
      expect(title.width, closeTo((size.width - 40) * 1.2, 1));
      expect(find.text('にちまんまん'), findsNothing);
      expect(
        tester.getTopLeft(find.widgetWithText(ElevatedButton, '學習')).dy -
            tester.getBottomLeft(find.textContaining('Words Loaded')).dy,
        closeTo(16, 4),
      );
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.text('收藏例句(0)'));
      expect(tester.takeException(), isNull);
      expect(
        tester.getTopLeft(find.text('例句(0)')).dy,
        greaterThan(tester.getTopLeft(find.text('收藏單字 (0)')).dy),
      );
      expect(
        tester.getTopLeft(find.text('收藏例句(0)')).dy,
        greaterThan(tester.getTopLeft(find.text('例句(0)')).dy),
      );
    }

    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPadding);
    addTearDown(tester.view.resetViewPadding);

    await expectFit(const Size(390, 844));
    await expectFit(const Size(375, 667));
  });

  test('中→日學習 keeps its own place in the flashcard list', () async {
    wordStudy.addBatch(words.length);
    zhJaStudy.nextIndex = 2;
    expect(zhJaStudy.addBatch(words.length), 10);
    expect(zhJaStudy.indexes.first, 2);
    expect(wordStudy.indexes.first, 0);

    zhJaStudy.beginSession();
    await zhJaStudy.save();
    await wordStudy.save();
    wordStudy.reset();
    zhJaStudy.reset();
    await wordStudy.load();
    await zhJaStudy.load();
    expect(wordStudy.nextIndex, 10);
    expect(zhJaStudy.indexes.first, 2);
    expect(zhJaStudy.sessionSnapshot.first, 2);
  });

  testWidgets('study stars save into the matching 收藏單字 list', (tester) async {
    wordStudy.indexes = [0];
    wordStudy.nextIndex = 1;
    await wordStudy.save();
    zhJaStudy.indexes = [1];
    zhJaStudy.nextIndex = 2;
    await zhJaStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('日→中單字(1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.star_border));
    await tester.pump();
    expect(words[0].isFavorite, isTrue);
    expect(words[0].isZhJaFavorite, isFalse);

    await tester.tap(find.byIcon(Icons.star));
    await tester.pump();
    expect(words[0].isFavorite, isFalse);

    await tester.tap(find.byIcon(Icons.star_border));
    await tester.pump();
    await tester.pageBack();
    await tester.pumpAndSettle();

    final zh = find.text('中→日單字(1)');
    await tester.ensureVisible(zh);
    await tester.tap(zh);
    await tester.pumpAndSettle();
    expect(find.text('意思1'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.star_border));
    await tester.pump();
    expect(words[1].isZhJaFavorite, isTrue);
    expect(words[1].isFavorite, isFalse);

    await tester.tap(find.text('答案'));
    await tester.pump();
    await tester.tap(find.byIcon(Icons.star).hitTestable());
    await tester.pump();
    expect(words[1].isZhJaFavorite, isFalse);

    await tester.tap(find.byIcon(Icons.star_border).hitTestable());
    await tester.pump();
    expect(words[1].isZhJaFavorite, isTrue);
    expect(words[0].isFavorite, isTrue);

    await tester.pumpWidget(
      const MaterialApp(
        key: ValueKey('favorites'),
        home: FavoriteWordsMenuPage(),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(1)'), findsOneWidget);
    expect(find.text('中→日單字(1)'), findsOneWidget);

    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('中→日學習 shows Chinese first and the Japanese answer', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();

    final closed = find.text('中→日單字(0)');
    await tester.ensureVisible(closed);
    expect(
      tester.getSize(find.widgetWithText(ElevatedButton, '中→日單字(0)')),
      studyQueueButtonSize,
    );
    expect(
      tester
          .widget<ElevatedButton>(
            find.widgetWithText(ElevatedButton, '中→日單字(0)'),
          )
          .onPressed,
      isNull,
    );

    final add = find.text('加10 個單字到中→日學習(1)');
    await tester.ensureVisible(add);
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(find.text('中→日單字(10)'), findsOneWidget);
    expect(wordStudy.indexes, isEmpty);

    final open = find.text('中→日單字(10)');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    expect(find.text('(1 of 10)'), findsOneWidget);
    expect(find.text('意思0'), findsOneWidget);
    expect(find.text('語0'), findsNothing);
    expect(find.text('go0'), findsNothing);
    expect(find.text('答案'), findsOneWidget);
    expect(find.byIcon(Icons.star_border), findsOneWidget);

    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    expect(find.text('語0'), findsWidgets);
    expect(find.text('ご0'), findsOneWidget);
    expect(find.text('go0'), findsOneWidget);
    expect(find.text('詞性：🔵 名詞'), findsOneWidget);
    expect(find.text('意思0'), findsWidgets);
    expect(find.text('例句'), findsOneWidget);

    final known = tester.getRect(find.widgetWithText(ElevatedButton, 'O'));
    final unknown = tester.getRect(find.widgetWithText(ElevatedButton, 'X'));
    expect(known.left, lessThan(unknown.left));
    expect(unknown.left - known.right, closeTo(56, 1));
    expect(tester.widget<Text>(find.text('O')).style?.color, Colors.green);
    expect(tester.widget<Text>(find.text('X')).style?.color, Colors.red);

    await tester.tap(find.widgetWithText(ElevatedButton, 'X'));
    await tester.pumpAndSettle();
    expect(find.text('(2 of 10)'), findsOneWidget);
    expect(find.text('意思1'), findsOneWidget);
    expect(zhJaStudy.indexes, hasLength(10));
  });

  testWidgets('finishing 中→日學習 restores that queue', (tester) async {
    zhJaStudy.indexes = [3];
    zhJaStudy.nextIndex = 4;
    await zhJaStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    final open = find.text('中→日單字(1)');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    expect(find.text('意思3'), findsOneWidget);

    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();
    expect(find.text('恭喜你背完目前的中翻日, 接下來你想做甚麼?'), findsOneWidget);

    await tester.tap(find.text('再重複一次'));
    await tester.pumpAndSettle();
    expect(find.text('中→日單字'), findsOneWidget);
    expect(find.text('(1 of 1)'), findsOneWidget);
    expect(find.text('意思3'), findsOneWidget);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('學習'), findsNothing);
    expect(zhJaStudy.indexes, [3]);
    expect(wordStudy.indexes, isEmpty);
  });

  testWidgets('重複 + 十個新單字 restores 中→日 and adds the next ten', (tester) async {
    zhJaStudy.indexes = [3];
    zhJaStudy.nextIndex = 4;
    await zhJaStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    final open = find.text('中→日單字(1)');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('重複 + 十個新單字'));
    await tester.pumpAndSettle();

    expect(find.text('中→日單字'), findsOneWidget);
    expect(find.text('(2 of 11)'), findsOneWidget);
    expect(find.text('意思4'), findsOneWidget);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('學習'), findsNothing);
    expect(zhJaStudy.indexes, [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1]);
    expect(wordStudy.indexes, isEmpty);
  });

  testWidgets('再來十個新單字 adds ten 中→日 words without restoring', (tester) async {
    zhJaStudy.indexes = [3];
    zhJaStudy.nextIndex = 4;
    await zhJaStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    final open = find.text('中→日單字(1)');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('再來十個新單字'));
    await tester.pumpAndSettle();

    expect(find.text('中→日單字'), findsOneWidget);
    expect(find.text('(1 of 10)'), findsOneWidget);
    expect(find.text('意思4'), findsOneWidget);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('學習'), findsNothing);
    expect(zhJaStudy.indexes, [4, 5, 6, 7, 8, 9, 10, 11, 0, 1]);
    expect(wordStudy.indexes, isEmpty);
  });

  testWidgets('marking the last word known opens the three choices', (
    tester,
  ) async {
    wordStudy.indexes = [3];
    wordStudy.nextIndex = 4;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    expect(find.text('日→中單字(1)'), findsOneWidget);

    await tester.tap(find.text('日→中單字(1)'));
    await tester.pumpAndSettle();
    expect(find.text('(1 of 1)'), findsOneWidget);
    expect(find.text('語3'), findsWidgets);

    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'X'));
    await tester.pumpAndSettle();
    expect(find.text('恭喜你背完目前的單字, 接下來你想做甚麼?'), findsNothing);
    expect(find.text('(1 of 1)'), findsOneWidget);
    expect(find.text('答案'), findsOneWidget);

    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();

    expect(find.text('恭喜你背完目前的單字, 接下來你想做甚麼?'), findsOneWidget);
    final repeat = find.widgetWithText(ElevatedButton, '再重複一次');
    final repeatPlus = find.widgetWithText(ElevatedButton, '重複 + 十個新單字');
    final tenNew = find.widgetWithText(ElevatedButton, '再來十個新單字');
    final repeatRect = tester.getRect(repeat);
    final repeatPlusRect = tester.getRect(repeatPlus);
    final tenNewRect = tester.getRect(tenNew);
    expect(repeatRect.width, closeTo(repeatRect.height, 0.5));
    expect(repeatPlusRect.width, closeTo(repeatRect.width, 0.5));
    expect(tenNewRect.width, closeTo(repeatRect.width, 0.5));
    expect(repeatRect.left, lessThan(repeatPlusRect.left));
    expect(repeatPlusRect.left, lessThan(tenNewRect.left));
    expect(
      repeatPlusRect.left - repeatRect.right,
      closeTo(tenNewRect.left - repeatPlusRect.right, 0.5),
    );
    final record = tester.getRect(
      find.widgetWithText(ElevatedButton, '紀錄進程與結束'),
    );
    expect(record.top, greaterThan(repeatRect.bottom));
    expect(record.left, closeTo(repeatRect.left, 1));
    expect(record.right, closeTo(tenNewRect.right, 1));

    await tester.tap(repeat);
    await tester.pumpAndSettle();
    expect(find.text('日→中單字'), findsOneWidget);
    expect(find.text('(1 of 1)'), findsOneWidget);
    expect(find.text('語3'), findsWidgets);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('學習'), findsNothing);
    expect(wordStudy.indexes, [3]);
  });

  testWidgets('重複 + 十個新單字 restores the session and adds the next ten', (
    tester,
  ) async {
    wordStudy.indexes = [3];
    wordStudy.nextIndex = 4;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('日→中單字(1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('重複 + 十個新單字'));
    await tester.pumpAndSettle();

    expect(find.text('日→中單字'), findsOneWidget);
    expect(find.text('(2 of 11)'), findsOneWidget);
    expect(find.text('語4'), findsWidgets);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('學習'), findsNothing);
    expect(wordStudy.indexes, [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1]);
  });

  testWidgets('再來十個新單字 adds the next ten without restoring', (tester) async {
    wordStudy.indexes = [3];
    wordStudy.nextIndex = 4;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('日→中單字(1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('再來十個新單字'));
    await tester.pumpAndSettle();

    expect(find.text('日→中單字'), findsOneWidget);
    expect(find.text('(1 of 10)'), findsOneWidget);
    expect(find.text('語4'), findsWidgets);
    expect(find.text('答案'), findsOneWidget);
    expect(find.text('學習'), findsNothing);
    expect(wordStudy.indexes, [4, 5, 6, 7, 8, 9, 10, 11, 0, 1]);
  });

  testWidgets('再重複一次 continues after the word that was just finished', (
    tester,
  ) async {
    wordStudy.indexes = [2, 3, 4];
    wordStudy.nextIndex = 5;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('日→中單字(3)'));
    await tester.pumpAndSettle();

    for (var round = 0; round < 3; round++) {
      await tester.tap(find.text('答案'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
      await tester.pumpAndSettle();
    }

    await tester.tap(find.text('再重複一次'));
    await tester.pumpAndSettle();
    expect(find.text('(1 of 3)'), findsOneWidget);
    expect(find.text('語2'), findsWidgets);
    expect(find.text('答案'), findsOneWidget);
    expect(wordStudy.indexes, [2, 3, 4]);
    expect(find.text('學習'), findsNothing);
  });

  test('紀錄進程與結束 continues after the last word of the batch', () {
    wordStudy.indexes = List<int>.generate(21, (offset) => 29 + offset);
    wordStudy.beginSession();
    wordStudy.nextIndex = 0;
    wordStudy.indexes = [];

    wordStudy.rememberBatchEnd(60);

    expect(wordStudy.nextIndex, 50);
    expect(wordStudy.indexes, isEmpty);
    expect(wordStudy.addBatch(60), 10);
    expect(wordStudy.indexes.first, 50);
    expect(wordStudy.indexes, List<int>.generate(10, (offset) => 50 + offset));
  });

  testWidgets('紀錄進程與結束 returns to 學習 and the next ten start after the batch', (
    tester,
  ) async {
    wordStudy.indexes = [2, 3, 4];
    wordStudy.nextIndex = 0;
    await wordStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('日→中單字(3)'));
    await tester.pumpAndSettle();

    for (var round = 0; round < 3; round++) {
      await tester.tap(find.text('答案'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
      await tester.pumpAndSettle();
    }

    expect(find.text('恭喜你背完目前的單字, 接下來你想做甚麼?'), findsOneWidget);
    await tester.tap(find.text('紀錄進程與結束'));
    await tester.pumpAndSettle();

    expect(find.text('學習'), findsOneWidget);
    expect(find.text('日→中單字(0)'), findsOneWidget);
    expect(wordStudy.indexes, isEmpty);
    expect(wordStudy.nextIndex, 5);
    expect(zhJaStudy.indexes, isEmpty);

    await tester.tap(find.text('加10 個單字(6)'));
    await tester.pumpAndSettle();
    expect(wordStudy.indexes.first, 5);
    expect(wordStudy.indexes, [5, 6, 7, 8, 9, 10, 11, 0, 1, 2]);
  });

  testWidgets('tapping outside the 中→日 finish box keeps the next batch', (
    tester,
  ) async {
    zhJaStudy.indexes = [2, 3, 4];
    zhJaStudy.nextIndex = 0;
    await zhJaStudy.save();

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();
    final open = find.text('中→日單字(3)');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();

    for (var round = 0; round < 3; round++) {
      await tester.tap(find.text('答案'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ElevatedButton, 'O'));
      await tester.pumpAndSettle();
    }

    expect(find.text('恭喜你背完目前的中翻日, 接下來你想做甚麼?'), findsOneWidget);
    await tester.tapAt(const Offset(8, 8));
    await tester.pumpAndSettle();

    expect(find.text('學習'), findsOneWidget);
    expect(find.text('中→日單字(0)'), findsOneWidget);
    expect(zhJaStudy.indexes, isEmpty);
    expect(zhJaStudy.nextIndex, 5);
    expect(wordStudy.nextIndex, 0);

    final add = find.text('加10 個單字到中→日學習(6)');
    await tester.ensureVisible(add);
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(zhJaStudy.indexes.first, 5);
    expect(wordStudy.indexes, isEmpty);
  });

  test('跳過50 moves the next 加10 start ahead by 50', () {
    wordStudy.indexes = [0, 1];
    wordStudy.nextIndex = 2;
    wordStudy.skipAhead(200);
    expect(wordStudy.indexes, [0, 1]);
    expect(wordStudy.nextIndex, 52);

    wordStudy.skipAhead(200);
    expect(wordStudy.nextIndex, 102);

    wordStudy.nextIndex = 160;
    wordStudy.skipAhead(200);
    expect(wordStudy.nextIndex, 0);

    wordStudy.nextIndex = 149;
    wordStudy.skipAhead(200);
    expect(wordStudy.nextIndex, 199);

    zhJaStudy.skipAhead(200);
    expect(zhJaStudy.nextIndex, 50);
    expect(wordStudy.nextIndex, 199);
  });

  testWidgets('加10 shows the next word number and 跳過50 jumps that start', (
    tester,
  ) async {
    words
      ..clear()
      ..addAll(List.generate(200, sample));

    await tester.pumpWidget(const MaterialApp(home: LearningPage()));
    await tester.pumpAndSettle();

    expect(find.text('加10 個單字(1)'), findsOneWidget);
    expect(find.text('加10 個單字到中→日學習(1)'), findsOneWidget);
    final addRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '加10 個單字(1)'),
    );
    final zhAddRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '加10 個單字到中→日學習(1)'),
    );
    final skips = find.widgetWithText(ElevatedButton, '跳過50');
    expect(skips, findsNWidgets(2));
    final firstSkip = tester.getRect(skips.at(0));
    final secondSkip = tester.getRect(skips.at(1));
    expect(firstSkip.left, greaterThan(addRect.right));
    expect(firstSkip.center.dy, closeTo(addRect.center.dy, 4));
    expect(firstSkip.width, studySkipWidth);
    expect(firstSkip.height, 36);
    expect(secondSkip.left, closeTo(firstSkip.left, 0.5));
    expect(secondSkip.right, closeTo(firstSkip.right, 0.5));
    expect(secondSkip.center.dy, closeTo(zhAddRect.center.dy, 4));

    final resetRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '重新整理 (單字)'),
    );
    final queueRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '日→中單字(0)'),
    );
    final zhResetRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '重新整理(中→日學習)'),
    );
    final zhQueueRect = tester.getRect(
      find.widgetWithText(ElevatedButton, '中→日單字(0)'),
    );
    expect(resetRect.left, closeTo(addRect.left, 0.5));
    expect(resetRect.right, closeTo(firstSkip.right, 0.5));
    expect(queueRect.left, closeTo(addRect.left, 0.5));
    expect(queueRect.right, closeTo(firstSkip.right, 0.5));
    expect(zhAddRect.left, closeTo(addRect.left, 0.5));
    expect(zhAddRect.right, closeTo(addRect.right, 0.5));
    expect(zhResetRect.left, closeTo(addRect.left, 0.5));
    expect(zhResetRect.right, closeTo(firstSkip.right, 0.5));
    expect(zhQueueRect.left, closeTo(addRect.left, 0.5));
    expect(zhQueueRect.right, closeTo(firstSkip.right, 0.5));

    await tester.tap(skips.at(0));
    await tester.pumpAndSettle();
    expect(find.text('加10 個單字(51)'), findsOneWidget);
    expect(find.text('加10 個單字到中→日學習(1)'), findsOneWidget);
    expect(wordStudy.nextIndex, 50);
    expect(wordStudy.indexes, isEmpty);

    await tester.tap(find.text('加10 個單字(51)'));
    await tester.pumpAndSettle();
    expect(wordStudy.indexes, List.generate(10, (index) => 50 + index));
    expect(find.text('加10 個單字(61)'), findsOneWidget);
    expect(find.text('日→中單字(10)'), findsOneWidget);

    await tester.ensureVisible(skips.at(1));
    await tester.tap(skips.at(1));
    await tester.pumpAndSettle();
    expect(find.text('加10 個單字到中→日學習(51)'), findsOneWidget);
    expect(zhJaStudy.nextIndex, 50);
    expect(zhJaStudy.indexes, isEmpty);
    expect(wordStudy.nextIndex, 60);
  });

  testWidgets('學習 answer shows the number without scrolling', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
    tester.view.viewPadding = const FakeViewPadding(top: 47, bottom: 34);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetPadding);
    addTearDown(tester.view.resetViewPadding);

    words
      ..clear()
      ..add(
        Vocabulary(
          kanji: '質問する',
          hiragana: 'しつもんする',
          romaji: 'shitsumonsuru',
          meaning: '提問',
          english: 'to ask a question',
          number: 965,
          wordType: 'サ変動詞',
        ),
      );
    wordStudy.indexes = [0];
    wordStudy.beginSession();

    await tester.pumpWidget(
      MaterialApp(theme: appTheme(), home: const StudySessionPage()),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pumpAndSettle();

    final button = tester.getRect(find.widgetWithText(ElevatedButton, '例句'));
    final number = tester.getRect(find.text('編號 965'));
    final viewport = tester.getRect(find.byType(Scrollable));
    final scrollable = tester.state<ScrollableState>(find.byType(Scrollable));
    expect(
      scrollable.position.maxScrollExtent,
      0,
      reason:
          'viewport ${scrollable.position.viewportDimension} '
          'button ${button.top}-${button.bottom} '
          'number ${number.top}-${number.bottom} '
          'view ${viewport.top}-${viewport.bottom} '
          'size ${tester.view.physicalSize / tester.view.devicePixelRatio}',
    );
    expect(button.top, greaterThanOrEqualTo(0));
    expect(number.top, greaterThanOrEqualTo(viewport.top));
    expect(number.bottom, lessThanOrEqualTo(viewport.bottom + 0.5));
    expect(button.bottom, lessThan(number.top));
  });

  testWidgets('學習 example shows the sentence pattern and rank', (tester) async {
    words
      ..clear()
      ..add(
        Vocabulary(
          kanji: '私',
          hiragana: 'わたし',
          romaji: 'watashi',
          meaning: '我',
          english: 'I',
          wordType: '🔵 名詞',
          exampleJapanese: '私は酒を飲みません。',
          exampleHiragana: 'わたしはさけをのみません。',
          exampleRomaji: 'Watashi wa sake o nomimasen.',
          exampleChinese: '我不喝酒。',
          exampleEnglish: "I don't drink alcohol.",
          examplePattern: '～ません（動詞否定）',
          exampleRank: 4,
        ),
      );
    wordStudy.indexes = [0];
    wordStudy.beginSession();

    await tester.pumpWidget(const MaterialApp(home: StudySessionPage()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('答案'));
    await tester.pump();
    await tester.tap(find.text('例句'));
    await tester.pump();

    expect(find.text('私は酒を飲みません。'), findsOneWidget);
    expect(
      tester.widget<Text>(find.text('私は酒を飲みません。')).style?.fontSize,
      32,
    );
    expect(
      tester.widget<Text>(find.text('Watashi wa sake o nomimasen.')).style?.fontSize,
      32,
    );
    expect(find.text('例句句型：～ません（動詞否定）'), findsOneWidget);
    expect(find.text('例句常用度排名：4'), findsOneWidget);
    expect(find.text('Go back'), findsOneWidget);
    final goBack = tester.getTopLeft(find.byKey(const Key('example-go-back')));
    expect(goBack.dy, greaterThan(0));

    await tester.tap(find.text('Go back'));
    await tester.pump();
    expect(find.text('私は酒を飲みません。'), findsNothing);
    expect(find.text('例句'), findsOneWidget);
    expect(find.text('Go back'), findsNothing);

    await tester.pump(const Duration(seconds: 2));
  });
}
