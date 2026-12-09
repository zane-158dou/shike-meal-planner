"""Run against a local Shike server, e.g. SHIKE_E2E_URL=http://127.0.0.1:5173.

Set SHIKE_ONBOARDING_EVIDENCE=1 to save PNGs in docs/evidence/onboarding,
or use --capture-assets to regenerate the localized WebPs (requires Pillow).
SHIKE_BROWSER_CHANNEL optionally selects an installed Chromium channel.
"""
import argparse
from io import BytesIO
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
LANGUAGES = ('en', 'zh-CN')
MESSAGES = {lang: json.loads((ROOT / 'locales' / f'{lang}.json').read_text(encoding='utf-8'))
            for lang in LANGUAGES}
ONBOARDING = 'shike.onboarding.v1'
LOCALE = 'shike.locale.v1'
WORKSPACE = 'shike.workspace.v1'
TITLE = '#shike-onboarding-title'
MILESTONE = 'first_shopping_list'
PROVIDER_API = re.compile(r'^/api/(?:plan|fitness|memory|next-cycle|weekly-optimization|'
                          r'places|google-places|diet-insights/explain)(?:/|$)')


def message(lang, key):
    result = MESSAGES[lang]
    for part in key.split('.'):
        result = result[part]
    return result


def button(scope, lang, key):
    return scope.get_by_role('button', name=message(lang, key), exact=True)


def local_json(page, key):
    return page.evaluate('key => JSON.parse(localStorage.getItem(key))', key)


def visit(page, base, view=''):
    response = page.goto(base + '/' + (f'#{view}' if view else ''))
    if response is not None:
        assert response.ok, f'Local Shike returned HTTP {response.status} for {response.url}'


def show_view(page, view):
    page.evaluate('view => { location.hash = view; }', view)
    expect(page).to_have_url(re.compile('#' + view + '$'))


def new_guest(browser, base, lang, width, height, *, seed=None, mobile=False):
    context = browser.new_context(locale=lang, viewport={'width': width, 'height': height},
                                  has_touch=mobile, is_mobile=mobile, device_scale_factor=1,
                                  color_scheme='light', reduced_motion='reduce', service_workers='block')
    forbidden = []

    def guard(route):
        url = urlsplit(route.request.url)
        if f'{url.scheme}://{url.netloc}' != base or PROVIDER_API.match(url.path):
            forbidden.append(f'{route.request.method} {route.request.url}')
            route.abort()
        else:
            route.continue_()

    context.route('**/*', guard)
    if seed is not None:
        data = json.dumps({LOCALE: lang, ONBOARDING: json.dumps(seed)})
        context.add_init_script(f'''for (const [key, value] of Object.entries({data})) {{
            if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
        }}''')
    page = context.new_page()
    page.set_default_timeout(20000)
    return page, forbidden


def assert_no_tour(page):
    # Wait across the auto-launch debounce after the application is ready.
    try:
        page.locator(TITLE).wait_for(state='visible', timeout=750)
    except PlaywrightTimeoutError:
        return
    raise AssertionError(f'Guide unexpectedly reopened: {page.locator(TITLE).text_content()}')


def title_is(page, lang, key):
    expect(page.locator('html')).to_have_attribute('lang', lang)
    expect(page.locator(TITLE)).to_have_text(message(lang, 'onboarding.' + key), timeout=20000)
    expect(page.locator(TITLE)).to_be_visible()
    return page.get_by_role('dialog', name=message(lang, 'onboarding.' + key), exact=True)


def intro_dialog(page, lang, intro):
    dialog = title_is(page, lang, f'intro.{intro}.title')
    image = dialog.get_by_role('img', name=message(lang, f'onboarding.intro.{intro}.alt'))
    src = f'/onboarding/{intro}-{lang}.webp'
    expect(image).to_have_attribute('src', src)
    page.wait_for_function('src => Array.from(document.images).some(image => '
                           'image.getAttribute("src") === src && image.complete && image.naturalWidth > 0)', arg=src)
    return dialog


def assert_no_overflow(page):
    assert page.evaluate('''viewportWidth => {
        const width = document.documentElement.clientWidth;
        const dialog = document.querySelector('dialog[open][aria-labelledby="shike-onboarding-title"]');
        const box = dialog?.getBoundingClientRect();
        return width === viewportWidth && document.documentElement.scrollWidth <= width + 1 &&
            document.body.scrollWidth <= width + 1 && (!dialog ||
                (box.left >= -1 && box.right <= width + 1 && dialog.scrollWidth <= dialog.clientWidth + 1));
    }''', page.viewport_size['width']), f'Horizontal overflow at viewport {page.viewport_size} on {page.url}'
    if page.locator('#shike-tour-body').is_visible():
        assert page.locator('#shike-tour-body').evaluate('''node => {
            const tip = node.parentElement, rect = tip.getBoundingClientRect();
            return rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1 &&
                rect.top >= -1 && rect.bottom <= innerHeight + 1 && tip.scrollWidth <= tip.clientWidth + 1;
        }'''), f'Spotlight tip extends beyond the viewport on {page.url}'

def assert_viewport_matrix(page):
    original = page.viewport_size
    try:
        for width, height in ((320, 568), (360, 800), (375, 812), (390, 844),
                              (414, 896), (430, 932), (768, 1024), (844, 390)):
            page.set_viewport_size({'width': width, 'height': height})
            page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
            assert_no_overflow(page)
    finally:
        page.set_viewport_size(original)


def evidence(page, name):
    if os.environ.get('SHIKE_ONBOARDING_EVIDENCE') == '1':
        dest = ROOT / 'docs' / 'evidence' / 'onboarding' / f'{name}.png'
        dest.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=dest, animations='disabled')


def visit_help(page, lang):
    show_view(page, 'mine')
    help_region = page.get_by_role('region', name=message(lang, 'onboarding.help'), exact=True)
    expect(button(help_region, lang, 'onboarding.restart')).to_be_enabled(timeout=20000)
    return help_region


def make_local_plan(page, lang):
    prefs = page.locator('[data-tour="meal-preferences"]')
    expect(prefs).to_be_enabled()
    prefs.click()
    dialog = page.get_by_role('dialog', name=message(lang, 'mealPlanner.preferences'), exact=True)
    dialog.locator('#days').select_option('1')
    dialog.locator('#days').press('Escape')
    expect(dialog).to_be_hidden()
    button(page, lang, 'plannerControls.generateLocal').click()
    expect(page.locator('#menu-heading')).to_be_visible(timeout=20000)
    page.wait_for_function('key => JSON.parse(localStorage.getItem(key))?.preferences?.days === 1', arg=WORKSPACE)
    workspace = local_json(page, WORKSPACE)
    assert workspace['slots'] and all(slot['day'] == 0 for slot in workspace['slots'])


def user_journey(browser, base, device, initial_lang, lang, width, height):
    page, forbidden = new_guest(browser, base, initial_lang, width, height, mobile=device == 'mobile')
    try:
        visit(page, base)
        dialog = title_is(page, initial_lang, 'intro.welcome.title')
        button(dialog, initial_lang, 'onboarding.start').click()

        def fitness_welcome(locale):
            dialog = intro_dialog(page, locale, 'fitness')
            expect(dialog.locator('[aria-current="step"]')).to_have_count(1)
            step = message(locale, 'onboarding.step').format(step=2, total=4)
            expect(dialog.get_by_role('button', name=step, exact=True)).to_have_attribute('aria-current', 'step')
            assert_no_overflow(page)
            return dialog

        dialog = fitness_welcome(initial_lang)
        evidence(page, f'{device}-welcome-{initial_lang}')
        expect(dialog.get_by_role('combobox')).to_be_enabled()
        dialog.get_by_role('combobox').select_option(lang)
        dialog = fitness_welcome(lang)
        if device == 'desktop':
            assert_viewport_matrix(page)
        assert page.evaluate('key => localStorage.getItem(key)', LOCALE) == lang
        assert local_json(page, ONBOARDING)['welcomeStep'] == 1
        page.reload()
        dialog = fitness_welcome(lang)
        evidence(page, f'{device}-welcome-{lang}')

        button(dialog, lang, 'onboarding.skipWelcome').click()
        expect(dialog).to_be_hidden()
        assert local_json(page, ONBOARDING)['welcome'] == 'skipped'
        page.reload()
        checklist = page.get_by_role('region', name=message(lang, 'onboarding.checklist'), exact=True)
        expect(checklist).to_be_visible(timeout=20000)
        assert_no_tour(page)
        show_view(page, 'fit')
        expect(page.locator('#fitness')).to_be_visible()
        assert_no_tour(page)
        assert local_json(page, ONBOARDING)['welcome'] == 'skipped'

        # Restart from Help and complete the welcome to reach the real goal picker.
        help_region = visit_help(page, lang)
        button(help_region, lang, 'onboarding.restart').click()
        dialog = title_is(page, lang, 'intro.welcome.title')
        button(dialog, lang, 'onboarding.start').click()
        for intro in ('fitness', 'planner'):
            dialog = intro_dialog(page, lang, intro)
            button(dialog, lang, 'onboarding.next').click()
        dialog = intro_dialog(page, lang, 'shopping')
        button(dialog, lang, 'onboarding.finishWelcome').click()
        dialog = title_is(page, lang, 'goalTitle')
        assert_no_overflow(page)
        if device == 'desktop':
            assert_viewport_matrix(page)
        daily = button(dialog, lang, 'onboarding.goals.daily')
        daily.click()
        expect(daily).to_have_attribute('aria-pressed', 'true')
        button(dialog, lang, 'onboarding.saveGoal').click()
        dialog = title_is(page, lang, 'tours.planner.title')
        expect(page).to_have_url(re.compile('#planner$'))
        # A real target is found only when the tour exposes its advance action.
        expect(button(dialog, lang, 'onboarding.next')).to_be_visible()
        assert local_json(page, ONBOARDING)['cursor'] == {'id': 'planner', 'step': 0}
        assert MILESTONE not in local_json(page, ONBOARDING)['completedTasks']
        assert_no_overflow(page)
        if device == 'desktop':
            assert_viewport_matrix(page)
        evidence(page, f'{device}-planner-spotlight-{lang}')
        button(dialog, lang, 'onboarding.exitTour').click()
        expect(dialog).to_be_hidden()

        make_local_plan(page, lang)
        page.wait_for_function('([key, id]) => JSON.parse(localStorage.getItem(key))?.completedTasks?.includes(id)',
                               arg=[ONBOARDING, MILESTONE])
        assert 'first_plan_generated' not in local_json(page, ONBOARDING)['completedTasks']
        button(checklist, lang, 'onboarding.expand').click()
        task = checklist.get_by_role('listitem').filter(has_text=message(lang, f'onboarding.tasks.{MILESTONE}'))
        expect(task.get_by_text(message(lang, 'onboarding.status.completed'), exact=True)).to_be_visible()
        button(page, lang, 'plannerControls.viewList').click()
        expect(page).to_have_url(re.compile('#shopping$'))
        expect(page.locator('.ingredient-row').first).to_be_visible()
        assert_no_overflow(page)
        evidence(page, f'{device}-shopping-{lang}')
        page.locator('.ingredient-row').first.get_by_role('checkbox').click()
        page.wait_for_function('key => JSON.parse(localStorage.getItem(key))?.checked?.length > 0', arg=WORKSPACE)
        before_plan, before_guide = local_json(page, WORKSPACE), local_json(page, ONBOARDING)

        help_region = visit_help(page, lang)
        guide_toggle = button(help_region, lang, 'onboarding.showGuides')
        if guide_toggle.is_visible():
            expect(button(help_region, lang, 'onboarding.helpTours.shopping')).to_be_hidden()
            guide_toggle.click()
            expect(help_region.get_by_role('listitem')).to_have_count(7)
        button(help_region, lang, 'onboarding.helpTours.shopping').click()
        dialog = title_is(page, lang, 'tours.shopping.title')
        expect(page).to_have_url(re.compile('#shopping$'))
        button(dialog, lang, 'onboarding.next').click()
        dialog = title_is(page, lang, 'tours.shoppingExport.title')
        assert_no_overflow(page)
        button(dialog, lang, 'onboarding.done').click()
        expect(dialog).to_be_hidden()
        assert local_json(page, ONBOARDING)['tourStatus']['shopping'] == 'completed'
        help_region = visit_help(page, lang)
        button(help_region, lang, 'onboarding.restart').click()
        dialog = title_is(page, lang, 'intro.welcome.title')
        button(dialog, lang, 'onboarding.skipWelcome').click()
        expect(dialog).to_be_hidden()
        page.reload()
        visit_help(page, lang)
        assert_no_tour(page)
        after_guide = local_json(page, ONBOARDING)
        for key in ('goal', 'goalStatus', 'completedTasks'):
            assert after_guide[key] == before_guide[key], (key, before_guide[key], after_guide[key])
        assert after_guide['goal'] == {'primary': 'daily', 'selected': ['daily']}
        assert local_json(page, WORKSPACE) == before_plan, 'Help replay changed the guest plan or shopping edits'
    finally:
        page.context.close()
        assert not forbidden, f'Unexpected AI, maps or non-local requests: {forbidden}'


def capture_assets(browser, base):
    from PIL import Image

    # Exact initial visitor shape, with welcome skipped; no plan or profile fixtures.
    seed = dict(version=1, welcome='skipped', welcomeStep=0, goalStatus='new', goal=None,
                tourStatus={}, cursor=None, journeyIndex=0, checklistDismissed=False,
                startedTasks=[], skippedTasks=[], completedTasks=[], plusHint=None)
    dest = ROOT / 'public' / 'onboarding'
    dest.mkdir(parents=True, exist_ok=True)
    for lang in LANGUAGES:
        page, forbidden = new_guest(browser, base, lang, 970, 840, seed=seed)
        try:
            visit(page, base, 'fit')
            expect(page.locator('html')).to_have_attribute('lang', lang, timeout=20000)
            expect(page.locator('#fit-age')).to_be_visible(timeout=20000)
            # Leave all profile fields empty and exclude the application/account chrome.
            for field in ('#fit-age', '#fit-height', '#fit-weight', '#fit-sex'):
                expect(page.locator(field)).to_have_value('')
            targets = (('fitness', '#fitness'), ('planner', 'section.planner'), ('shopping', None))
            for name, selector in targets:
                if name == 'planner':
                    show_view(page, 'planner')
                    # At this responsive width the genuine form stacks, keeping all controls legible in the welcome art.
                    page.set_viewport_size({'width': 610, 'height': 840})
                    expect(button(page, lang, 'plannerControls.generateLocal')).to_be_enabled(timeout=20000)
                elif name == 'shopping':
                    make_local_plan(page, lang)
                    page.set_viewport_size({'width': 1120, 'height': 840})
                    show_view(page, 'shopping')
                    expect(page.locator('.ingredient-row').first).to_be_visible(timeout=20000)
                page.evaluate('window.scrollTo(0, 0)')
                expect(page.locator(TITLE)).to_be_hidden()
                page.evaluate('document.fonts.ready')
                png = capture_panel(page, selector)
                out = dest / f'{name}-{lang}.webp'
                with Image.open(BytesIO(png)) as image:
                    image = image.convert('RGB')
                    image.thumbnail((900, 600), Image.Resampling.LANCZOS)
                    # Match the welcome frame without cropping translated labels or stretching the UI.
                    scale = max((image.width + 2) // 3, (image.height + 1) // 2)
                    canvas = Image.new('RGB', (scale * 3, scale * 2), color=image.getpixel((0, 0)))
                    canvas.paste(image, ((canvas.width - image.width) // 2, (canvas.height - image.height) // 2))
                    canvas.save(out, 'WEBP', quality=86, method=6)
                print(f'{out.relative_to(ROOT)} ({out.stat().st_size:,} bytes)')
        finally:
            page.context.close()
            assert not forbidden, f'Unexpected AI, maps or non-local requests: {forbidden}'


def capture_panel(page, selector):
    if selector:
        return page.locator(selector).screenshot(animations='disabled')
    heading = page.locator('.shopping-heading').bounding_box()
    layout = page.locator('.shopping-layout').bounding_box()
    rows = page.locator('.ingredient-row')
    row = rows.nth(min(4, rows.count() - 1)).bounding_box()
    # Include actual ingredients, quantities, and navigation, but not the page shell.
    return page.screenshot(animations='disabled', clip={'x': int(heading['x']), 'y': int(heading['y']),
        'width': int(layout['width']), 'height': int(row['y'] + row['height'] + 8 - heading['y'])})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--capture-assets', action='store_true', help='Regenerate the six product screenshots')
    args = parser.parse_args()
    base = os.environ.get('SHIKE_E2E_URL', 'http://127.0.0.1:5173').rstrip('/')
    if not re.fullmatch(r'http://(?:127\.0\.0\.1|localhost|\[::1\]):\d+', base):
        parser.error('SHIKE_E2E_URL must be an HTTP loopback origin with an explicit port')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.environ.get('SHIKE_BROWSER_CHANNEL') or None,
                                             args=['--disable-background-networking', '--no-proxy-server'])
        if args.capture_assets:
            capture_assets(browser, base)
        else:
            user_journey(browser, base, 'desktop', 'en', 'zh-CN', 1280, 900)
            user_journey(browser, base, 'mobile', 'zh-CN', 'en', 320, 700)
            print('PASS onboarding: bilingual persistence, skip, daily spotlight, local grocery milestone, help replay, responsive layout, no provider requests')
        browser.close()


if __name__ == '__main__':
    main()
