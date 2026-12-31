import React from 'react';
import {defineMessages, FormattedMessage, intlShape, injectIntl} from 'react-intl';
import classNames from 'classnames';
import styles from './loader.css';
import PropTypes from 'prop-types';
import bindAll from 'lodash.bindall';

import topBlock from './top-block.svg';
import middleBlock from './middle-block.svg';
import bottomBlock from './bottom-block.svg';

import * as progressMonitor from './tw-progress-monitor';
import isScratchDesktop from '../../lib/isScratchDesktop';

// tw:
// we make some rather large changes here:
//  - remove random message, replaced with message dependent on what is actually being loaded
//  - add a progress bar
//  - bring in intl so that we can translate everything
// The way of doing this is extremely unusual and weird compared to how things are typically done for performance.
// This is because react updates are too performance crippling to handle the progress bar rapidly updating.

const mainMessages = {
    'gui.loader.headline': (
        <FormattedMessage
            defaultMessage="Loading Project"
            description="Main loading message"
            id="gui.loader.headline"
        />
    ),
    'gui.loader.creating': (
        <FormattedMessage
            defaultMessage="Creating Project"
            description="Main creating message"
            id="gui.loader.creating"
        />
    ),
    'pm.loader.playground': (
        <FormattedMessage
            defaultMessage="Loading Playground"
            description="Playground load message"
            id="pm.loader.playground"
        />
    )
};

const messages = defineMessages({
    generic: {
        defaultMessage: 'Loading project …',
        description: 'Initial generic loading message',
        id: 'tw.loader.generic'
    },
    projectData: {
        defaultMessage: 'Downloading project data …',
        description: 'Appears when loading project data',
        id: 'tw.loader.data'
    },
    assetsKnown: {
        defaultMessage: 'Downloading assets ({complete}/{total}) …',
        description: 'Appears when loading project assets and amount of assets is known',
        id: 'tw.loader.assets.known'
    },
    assetsUnknown: {
        defaultMessage: 'Downloading assets …',
        description: 'Appears when loading project assets but amount of assets is unknown',
        id: 'tw.loader.assets.unknown'
    }
});

const UTList = [
    'Minecraft is amazing!',
    'Evil larry will come into your closet at night.',
    'Why are you here, please, say hello for no reason',
    'heheheh, i see you',
    'freaky billy, that one is watching you',
    'I jumped into the amazing place',
    'Do you like dogs?',
    'Who are reading dese tips?',
    'I like turtles',
    'Did you know? The earth is flat!',
    'Why is the sky blue?',
    'I love cats!',
    'Did you know? you are special!',
    'Why did the chicken cross the road?',
    'I am watching you sleep',
    'Do you like pancakes?',
    'Why is water wet?',
    'Have you ever seen a unicorn?',
    'Do you believe in magic?',
    'Why do we dream?',
    'this was made by KeyeTheWizard',
    'Did you know? KeyeTheWizard has made a lot of websites?',
    'weird tips are weird',
    'I am a loader tip',
    'Loading the loading screen… loading the loading',
    'there is a lot of these "tips", there are exactly {LENGTH} of them',
    'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    'PebbleMod is cool',
    '@carters3421 on Scratch made the Purple Square Guy Sprite, its basically his mascot!',
    'Also check out <a style="color: lightgray;" href="https://www.ampmod.dev/">AmpMod</a>!',
    'PebbleMod is based off the source code of PenguinMod, which is based off TurboWarp, which is based off Scratch. M O D C E P T I O N.',
    'Crazy? I was crazy once. They locked me in a room, a rubber room. A rubber room with rats. And rats make me crazy.',
    "Snail IDE.",
    "I LOVE PENGUINMOD, AMPMOD, LIBREKITTEN, OMNIBLOCKS, SNAIL IDE AND ELECTRAMOD!!!",
    "In 2089, literally nothing will happen.",
    "Did you know? You can post your projects outside of the Snail IDE community. You can check it out.",
    "number 15 burger king foot lettuce",
    "nmsderp the goat",
    "Dogs",
    "penguinmod:menguinpod, pebblemod:mebblepod",
    "If the creator of PebbleMod (ktw44) enjoys your project, he will give you the COOL badge.",
    "The first project to be uploaded on PebbleMod that still exists is (idk) keep in mind this lasted through over 3 server changes",
    "PebbleMod Noticed ScratchDaPony :)",
    "@redspacecat is remaking Geometry Dash in Snail IDE, with level sharing!",
    "Blud is reading this tip 💀💀💀",
    "Dogs are cool.",
    "Suprising fact: PebbleMod used to have inconsistent coloring. :O",
    "T̸̮͎̿̏̇̾̑̒̑͐͠͠͝h̷̨͕̤͔̻̅̽̔́͋͐͑̄̈́̊̈́̕͘͘͠e̷͕̺͛͌̂͑͆́̈̀̽͂̄͋̉̈́ ̶̛̦̙͋̅͑̀̀͆̈́͋̃͆̕͘͜͝͝ṡ̸̛̮̺̣̻͖̥̀̓́̊͐̆̃̍̓̋̕͘͝ṅ̴̠͈̣͈̼͎͕͇̥̥̺͚͍͙̒̇̈́͝a̵̩̮͓̭̰͊̈́̑ͅi̴̢͙̖͍̘̙̭͕̺̩̙̼͊̃̂̓̆̅̂͋ļ̸̟̻̾͐̿̈́̋̓́̽̋̅̅̿̚̕͠s̵̬̥͑͑͊͝ ̷̢͈̲̹͇̪̹̤̯̟͚͍̣̭͈̐̌̀́́̈́̚ẅ̴̧̟͚̦͇͇̲̼̜̻̗̣̣̤́̂̾̉ͅi̵̭̰̘̽̆ļ̵̮̜̥̗̞̼̼̈́̓́l̶͍͌͋̅̔͘̚ ̴̛̛̖̪̗̗̞͓̱̱̻͔͈̗̘̉̄̋̐͐͘̚͜ͅr̵̡̧̫͍̭̩͒͌̈́̎̎͒͂̇̕ḯ̴̛̛̖̜͔̖͍̦̗͇̎̿̍͜͜ŝ̵̪̗͔͍̣͙͙͓̋̾̒̈́e̸̥̠͇̲̟̭͓͊ ̶̜͕̹̺͆͒͑̊̽̉͊̓͆̆̎̃̕͝ư̵̺͔͇̖̰̹̥̗̅̉͐̋̽͋̋̿̋p̸͍̫̿̄͗̏̐̈́ͅ.̷͔̰͕͚̹͉̲̍̈́",
    "Maybe in another universe, dogss will lose bones.",
    "A snail (or was it Bibi?) just ate your soul. /j (or is it?)",
    '<a style="color: lightgray;" href="https://scratch.mit.edu/users/Keyethewizard44/">KeyeTheWizard was here.</a>',
    'oh no cringe',
    'me when i wake up in the middle of the night<br/><img src="https://corsproxy.io/?https%3A%2F%2Fpbs.twimg.com%2Fmedia%2FFZyQ8-eagAAunGr%3Fformat%3Djpg%26name%3Dmedium" width="50" height="50"/>',
    'The name of PebbleMod was inspired by an old Scratch 1.4 mod <small>(not gandi ide)</small>',
    '3 mods deep!'
];

// Replace the placeholder with the actual length
UTList[25] = UTList[25].replace('{LENGTH}', UTList.length);
let unhelpfulTip = UTList[Math.floor(Math.random() * UTList.length)]; // abrivated into UT for "unhelpful tips"

class LoaderComponent extends React.Component {
    constructor (props) {
        super(props);
        this._state = 0;
        this.progress = 0;
        this.complete = 0;
        this.total = 0;
        bindAll(this, [
            'barInnerRef',
            'handleProgressChange',
            'messageRef'
        ]);
    }
    componentDidMount () {
        if (!isScratchDesktop()) {
            progressMonitor.setProgressHandler(this.handleProgressChange);
        }
        this.updateMessage();
    }
    componentDidUpdate () {
        this.update();
    }
    componentWillUnmount () {
        // force completion
        this.progress = 1;
        this.update();
        progressMonitor.setProgressHandler(() => {});
    }
    handleProgressChange (state, progress, complete, total) {
        if (state !== this._state) {
            this._state = state;
            this.updateMessage();
        }
        this.progress = progress;
        this.complete = complete;
        this.total = total;
        this.update();
    }
    update () {
        if (this.barInner) {
            this.barInner.style.width = `${this.progress * 100}%`;
        }
        if (this._state === 2) {
            this.updateMessage();
        }
    }
    updateMessage () {
        if (this._state === 0) {
            this.message.textContent = this.props.intl.formatMessage(messages.generic);
        } else if (this._state === 1) {
            this.message.textContent = this.props.intl.formatMessage(messages.projectData);
        } else if (this.total > 0) {
            this.message.textContent = this.props.intl.formatMessage(messages.assetsKnown, {
                complete: this.complete,
                total: this.total
            });
        } else {
            this.message.textContent = this.props.intl.formatMessage(messages.assetsUnknown);
        }
    }
    barInnerRef (element) {
        this.barInner = element;
    }
    messageRef (element) {
        this.message = element;
    }
    render () {
        return (
            <div
                className={classNames(styles.background, {
                    [styles.fullscreen]: this.props.isFullScreen
                })}
            >
                <div className={styles.container}>
                    <div className={styles.blockAnimation}>
                        <img
                            className={styles.topBlock}
                            src={topBlock}
                        />
                        <img
                            className={styles.middleBlock}
                            src={middleBlock}
                        />
                        <img
                            className={styles.bottomBlock}
                            src={bottomBlock}
                        />
                    </div>
                    <div className={styles.title}>
                        {mainMessages[this.props.messageId]}
                    </div>
                    <div className={styles.messageContainerOuter}>
                        <div
                            className={styles.messageContainerInner}
                            ref={this.messageRef}
                        />
                    </div>
                    <div>
                    <div>{unhelpfulTip}</div>
                    </div>
                    {!isScratchDesktop() && (
                        <div className={styles.twProgressOuter}>
                            <div
                                className={styles.twProgressInner}
                                ref={this.barInnerRef}
                            />
                        </div>
                    )}
                </div>
            </div>
        );
    }
}

LoaderComponent.propTypes = {
    isFullScreen: PropTypes.bool,
    intl: intlShape.isRequired,
    messageId: PropTypes.string
};
LoaderComponent.defaultProps = {
    isFullScreen: false,
    messageId: 'gui.loader.headline'
};

export default injectIntl(LoaderComponent);
